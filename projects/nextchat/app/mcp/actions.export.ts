// Unitex: used instead of actions.ts in the static export (BUILD_MODE=export, see next.config.mjs).
// MCP runs on NextChat's server, and a static export has none, so it is reported as off.
const off = async (..._args: any[]): Promise<any> => {
  throw new Error("MCP needs NextChat's server");
};
export const getClientsStatus = async (..._args: any[]) => ({});
export const getClientTools = async (..._args: any[]) => null;
export const getAvailableClientsCount = async (..._args: any[]) => 0;
export const getAllTools = async (..._args: any[]) => [];
export const initializeMcpSystem = async (..._args: any[]) => undefined;
export const addMcpServer = off;
export const pauseMcpServer = off;
export const resumeMcpServer = off;
export const removeMcpServer = off;
export const restartAllClients = off;
export const executeMcpAction = off;
export const getMcpConfigFromFile = async (..._args: any[]) => ({ mcpServers: {} });
export const isMcpEnabled = async () => false;
