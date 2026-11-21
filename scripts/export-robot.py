"""
Export the rigged Blender MCP robot to a web GLB, with its animations.

Run it with Blender 5.x (headless): the .blend was saved by Blender 5.2 (the
Steam install). Blender 4.5 LTS opens it with "expect loss of data", lists
5.x's internal UV attributes as UV maps, and its Cycles kernels fail on an
RTX 50-series GPU, so the script refuses to run on anything older than 5.0:

    blender -b --python scripts/export-robot.py -- \
        [--blend C:/Users/Intel/Desktop/claude/blender-mcp/character.blend] \
        [--out media-src/models/blender-mcp-robot/robot-raw.glb] [--tex 1024]

Then optimise it for the site (meshopt, WebP textures, no Draco):

    npx gltf-transform optimize media-src/models/blender-mcp-robot/robot-raw.glb \
        public/models/blender-mcp-robot/robot.glb \
        --compress meshopt --texture-compress webp --texture-size 1024 \
        --simplify false --join false --instance false --palette false

What it does, and why:

1. Keeps only the robot (its armature and mesh). Cameras, lights, the floor
   and the film's NLA edit are left out.
2. Bakes the procedural materials to textures. glTF cannot carry Blender
   node trees: the edge wear (Geometry > Pointiness), the noise roughness and
   the glowing seams/eyes/reactor (masks over Generated coordinates) would all
   be lost. Each shader input is baked through an Emission shader with Cycles
   (EMIT bakes the exact value, unlike Diffuse Color, which is black on metal)
   into one shared UV atlas:
     - base colour (sRGB),
     - roughness (G) + metallic (B) packed as glTF's metallicRoughness map,
     - emission (sRGB), divided by EMISSION_STRENGTH, which goes back in as
       KHR_materials_emissive_strength.
   The robot is baked in its rest pose, with the subdivision level it is
   exported at, so the atlas matches the exported UVs exactly.
3. Replaces each material with a plain Principled BSDF over those textures
   (keeping its clearcoat), which the glTF exporter writes 1:1.
4. Exports every action (Idle, Walk, Walk_Travel, Jump, Attack) as its own
   glTF animation, skinned, Y-up, with the subdivision applied.
"""

from __future__ import annotations

import math
import os
import sys

import bpy

DEFAULT_BLEND = r"C:\Users\Intel\Desktop\claude\blender-mcp\character.blend"
REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DEFAULT_OUT = os.path.join(
    REPO, "media-src", "models", "blender-mcp-robot", "robot-raw.glb"
)

#: Peak emission strength in the source materials (Robot_Red's seams/eyes).
EMISSION_STRENGTH = 10.0
#: Subdivision level of the exported mesh (the source renders at 2).
SUBDIVISION_LEVEL = 1
BAKE_SAMPLES = 16
BAKE_MARGIN_PX = 8


def parse_args() -> dict:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    args = {"blend": DEFAULT_BLEND, "out": DEFAULT_OUT, "tex": 1024}
    i = 0
    while i < len(argv):
        key = argv[i].lstrip("-")
        if key not in args or i + 1 >= len(argv):
            raise SystemExit(f"unknown or incomplete argument: {argv[i]}")
        args[key] = int(argv[i + 1]) if key == "tex" else argv[i + 1]
        i += 2
    return args


def log(*parts) -> None:
    print("[export-robot]", *parts, flush=True)


# ---------------------------------------------------------------- scene


def find_robot():
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        rig = next(
            (m.object for m in obj.modifiers if m.type == "ARMATURE" and m.object),
            None,
        )
        if rig is not None:
            return rig, obj
    raise SystemExit("no skinned mesh (mesh with an Armature modifier) found")


def keep_only(rig, mesh) -> None:
    for obj in list(bpy.data.objects):
        if obj not in (rig, mesh):
            bpy.data.objects.remove(obj, do_unlink=True)
    # The rig is hidden in the source file's view layer: a hidden object cannot
    # be selected, and the exporter (use_selection) would drop the skin and
    # every animation with it.
    for obj in (rig, mesh):
        obj.hide_set(False)
        obj.hide_viewport = False
        obj.hide_select = False
    # The film's edit (NLA strips) and the mesh object's stray action are not
    # part of the rig; the actions themselves stay.
    if rig.animation_data:
        for track in list(rig.animation_data.nla_tracks):
            rig.animation_data.nla_tracks.remove(track)
        rig.animation_data.action = None
    if mesh.animation_data:
        mesh.animation_data_clear()
    for action in list(bpy.data.actions):
        if action.name.startswith("HeroCam"):
            bpy.data.actions.remove(action)


def set_subdivision(mesh) -> None:
    for mod in mesh.modifiers:
        if mod.type == "SUBSURF":
            mod.levels = SUBDIVISION_LEVEL
            mod.render_levels = SUBDIVISION_LEVEL


def make_bake_uv(mesh) -> str:
    """A fresh non-overlapping UV atlas for the bake (Smart UV Project)."""
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh
    uv = mesh.data.uv_layers.new(name="Bake")
    mesh.data.uv_layers.active = uv
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    for layer in list(mesh.data.uv_layers):
        if layer.name != "Bake":
            mesh.data.uv_layers.remove(layer)
    mesh.data.uv_layers["Bake"].active = True
    mesh.data.uv_layers["Bake"].active_render = True
    return "Bake"


# ----------------------------------------------------------------- bake


def use_gpu_if_available(scene) -> str:
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
    except KeyError:
        return "CPU"
    for kind in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
        except TypeError:
            continue
        devices = [d for d in prefs.devices if d.type == kind]
        if devices:
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            return kind
    scene.cycles.device = "CPU"
    return "CPU"


def used_materials(mesh):
    used = {p.material_index for p in mesh.data.polygons}
    return [
        slot.material
        for i, slot in enumerate(mesh.material_slots)
        if i in used and slot.material is not None
    ]


def principled(material):
    node = next(
        (n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"),
        None,
    )
    if node is None:
        raise SystemExit(f"material {material.name} has no Principled BSDF")
    return node


def output_node(material):
    return next(
        n
        for n in material.node_tree.nodes
        if n.type == "OUTPUT_MATERIAL" and n.is_active_output
    )


def source_of(socket):
    """(linked output socket, None) or (None, default value) of an input."""
    if socket.is_linked:
        return socket.links[0].from_socket, None
    return None, socket.default_value


def feed(tree, value_source, target_socket, scale: float = 1.0) -> list:
    """
    Connect a socket's source (link or constant) to target, times scale.
    Returns the helper nodes it created, for the caller to remove.
    """
    link, value = value_source
    if link is not None and scale == 1.0:
        tree.links.new(link, target_socket)
        return []
    if link is not None:
        mul = tree.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = scale
        tree.links.new(link, mul.inputs[0])
        tree.links.new(mul.outputs[0], target_socket)
        return [mul]
    if target_socket.type == "VALUE":
        target_socket.default_value = (
            value * scale if not hasattr(value, "__len__") else value[0] * scale
        )
        return []
    if hasattr(value, "__len__"):
        target_socket.default_value = (
            value[0] * scale,
            value[1] * scale,
            value[2] * scale,
            1.0,
        )
    else:
        v = value * scale
        target_socket.default_value = (v, v, v, 1.0)
    return []


def bake_channel(scene, materials, image, wire) -> None:
    """
    Bake one channel: for every material, `wire(tree, principled, emission)`
    feeds the value into a temporary Emission shader (and returns any helper
    nodes it made), which is baked (EMIT) into `image`. The original surface
    link is restored afterwards.
    """
    restore = []
    for mat in materials:
        tree = mat.node_tree
        out = output_node(mat)
        old = out.inputs["Surface"].links[0].from_socket
        emission = tree.nodes.new("ShaderNodeEmission")
        emission.inputs["Strength"].default_value = 1.0
        helpers = wire(tree, principled(mat), emission)
        tree.links.new(emission.outputs[0], out.inputs["Surface"])
        target = tree.nodes.new("ShaderNodeTexImage")
        target.image = image
        tree.nodes.active = target
        restore.append((mat, old, out, [emission, target, *helpers]))
    bpy.ops.object.bake(
        type="EMIT", margin=BAKE_MARGIN_PX, use_clear=True, target="IMAGE_TEXTURES"
    )
    for mat, old, out, temporary in restore:
        mat.node_tree.links.new(old, out.inputs["Surface"])
        for node in temporary:
            mat.node_tree.nodes.remove(node)


def float_image(name: str, size: int):
    img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Linear Rec.709"
    return img


def linear_to_srgb(values):
    import numpy as np

    v = np.clip(values, 0.0, 1.0)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)


def save_png(name: str, size: int, rgba, path: str, color: bool):
    img = bpy.data.images.new(name, size, size, alpha=False)
    img.colorspace_settings.name = "sRGB" if color else "Non-Color"
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    img.reload()
    return img


def bake_textures(scene, mesh, size: int, tmp_dir: str):
    import numpy as np

    materials = used_materials(mesh)
    log("baking", [m.name for m in materials], f"at {size}px")

    def read(img):
        a = np.empty(size * size * 4, dtype=np.float32)
        img.pixels.foreach_get(a)
        return a.reshape(size, size, 4)

    base = float_image("bake_base", size)
    bake_channel(
        scene,
        materials,
        base,
        lambda t, p, e: feed(t, source_of(p.inputs["Base Color"]), e.inputs["Color"]),
    )
    rough = float_image("bake_rough", size)
    bake_channel(
        scene,
        materials,
        rough,
        lambda t, p, e: feed(t, source_of(p.inputs["Roughness"]), e.inputs["Color"]),
    )
    metal = float_image("bake_metal", size)
    bake_channel(
        scene,
        materials,
        metal,
        lambda t, p, e: feed(t, source_of(p.inputs["Metallic"]), e.inputs["Color"]),
    )
    glow = float_image("bake_glow", size)

    def wire_glow(t, p, e):
        return feed(
            t, source_of(p.inputs["Emission Color"]), e.inputs["Color"]
        ) + feed(
            t,
            source_of(p.inputs["Emission Strength"]),
            e.inputs["Strength"],
            1.0 / EMISSION_STRENGTH,
        )

    bake_channel(scene, materials, glow, wire_glow)

    out = {}
    b = read(base)
    b[..., :3] = linear_to_srgb(b[..., :3])
    b[..., 3] = 1.0
    out["base"] = save_png(
        "robot_basecolor", size, b, os.path.join(tmp_dir, "robot_basecolor.png"), True
    )
    r = read(rough)[..., 0]
    m = read(metal)[..., 0]
    orm = np.stack(
        [np.ones_like(r), np.clip(r, 0, 1), np.clip(m, 0, 1), np.ones_like(r)], axis=-1
    )
    out["orm"] = save_png(
        "robot_orm", size, orm, os.path.join(tmp_dir, "robot_orm.png"), False
    )
    g = read(glow)
    g[..., :3] = linear_to_srgb(g[..., :3])
    g[..., 3] = 1.0
    out["glow"] = save_png(
        "robot_emissive", size, g, os.path.join(tmp_dir, "robot_emissive.png"), True
    )
    for img in (base, rough, metal, glow):
        bpy.data.images.remove(img)
    return materials, out


def rebuild_material(mat, textures, uv_name: str) -> None:
    """A plain Principled BSDF over the baked atlas, keeping the clearcoat."""
    p = principled(mat)
    coat = p.inputs["Coat Weight"].default_value
    coat_rough = p.inputs["Coat Roughness"].default_value
    # The robot is a closed mesh: single-sided (glTF doubleSided false) halves the
    # fragment work at no visual cost.
    mat.use_backface_culling = True
    tree = mat.node_tree
    tree.nodes.clear()
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    bsdf = tree.nodes.new("ShaderNodeBsdfPrincipled")
    tree.links.new(bsdf.outputs[0], out.inputs["Surface"])
    uv = tree.nodes.new("ShaderNodeUVMap")
    uv.uv_map = uv_name

    def tex(image):
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        tree.links.new(uv.outputs["UV"], node.inputs["Vector"])
        return node

    tree.links.new(tex(textures["base"]).outputs["Color"], bsdf.inputs["Base Color"])
    orm = tex(textures["orm"])
    split = tree.nodes.new("ShaderNodeSeparateColor")
    tree.links.new(orm.outputs["Color"], split.inputs["Color"])
    tree.links.new(split.outputs["Green"], bsdf.inputs["Roughness"])
    tree.links.new(split.outputs["Blue"], bsdf.inputs["Metallic"])
    tree.links.new(
        tex(textures["glow"]).outputs["Color"], bsdf.inputs["Emission Color"]
    )
    bsdf.inputs["Emission Strength"].default_value = EMISSION_STRENGTH
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = coat_rough


# --------------------------------------------------------------- export


def export(rig, mesh, out: str) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = rig
    wanted = {
        "filepath": out,
        "export_format": "GLB",
        "use_selection": True,
        "export_apply": True,
        "export_yup": True,
        "export_texcoords": True,
        "export_normals": True,
        "export_tangents": False,
        "export_materials": "EXPORT",
        "export_image_format": "AUTO",
        "export_cameras": False,
        "export_lights": False,
        "export_extras": False,
        "export_skins": True,
        "export_all_influences": False,
        "export_def_bones": False,
        "export_morph": False,
        "export_animations": True,
        "export_animation_mode": "ACTIONS",
        "export_frame_range": False,
        "export_force_sampling": True,
        "export_optimize_animation_size": True,
        "export_anim_single_armature": True,
        "export_reset_pose_bones": True,
        "export_rest_position_armature": True,
    }
    available = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    skipped = sorted(k for k in wanted if k not in available)
    if skipped:
        log("exporter has no option(s):", skipped)
    bpy.ops.export_scene.gltf(**{k: v for k, v in wanted.items() if k in available})


def main() -> None:
    if bpy.app.version < (5, 0, 0):
        raise SystemExit(
            f"Blender {bpy.app.version_string}: character.blend was saved by 5.2; "
            "run this script with Blender 5.x"
        )
    args = parse_args()
    out = os.path.abspath(args["out"])
    os.makedirs(os.path.dirname(out), exist_ok=True)
    tmp_dir = os.path.join(os.path.dirname(out), "bake")
    os.makedirs(tmp_dir, exist_ok=True)

    log("Blender", bpy.app.version_string, "opening", args["blend"])
    bpy.ops.wm.open_mainfile(filepath=args["blend"])
    scene = bpy.context.scene
    rig, mesh = find_robot()
    log("rig", rig.name, "mesh", mesh.name)
    keep_only(rig, mesh)
    set_subdivision(mesh)

    rig.data.pose_position = "REST"
    uv_name = make_bake_uv(mesh)

    scene.render.engine = "CYCLES"
    log("cycles device", use_gpu_if_available(scene))
    scene.cycles.samples = BAKE_SAMPLES
    scene.render.bake.margin = BAKE_MARGIN_PX
    bpy.ops.object.select_all(action="DESELECT")
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = mesh

    materials, textures = bake_textures(scene, mesh, args["tex"], tmp_dir)
    for mat in materials:
        rebuild_material(mat, textures, uv_name)
    rig.data.pose_position = "POSE"

    export(rig, mesh, out)
    log("actions", sorted(a.name for a in bpy.data.actions))
    log("wrote", out, os.path.getsize(out), "bytes")


if __name__ == "__main__":
    main()
