import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";

// vitest runs without globals, so React Testing Library cannot register its
// own cleanup: unmount whatever a test rendered, after every test, here.
afterEach(cleanup);
