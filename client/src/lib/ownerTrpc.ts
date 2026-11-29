// Keep all feature hooks on the single provider mounted by client/src/main.tsx.
// Both names intentionally share the same React context and transport.
export { trpc as ownerTrpc } from "./trpc";
