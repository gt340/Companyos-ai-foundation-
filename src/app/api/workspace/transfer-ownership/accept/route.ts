// Keep the legacy /accept endpoint on the same implementation as
// /api/workspace/transfer-ownership. A second copy of the transfer state
// machine can drift and reintroduce inconsistent authorization or replay bugs.
export { POST } from "../route";
