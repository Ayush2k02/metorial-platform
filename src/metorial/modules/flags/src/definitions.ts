import { MachineAccess, Organization, User } from '@metorial/db';

export type Flags = {
  'test-flag': boolean;

  'metorial-gateway-enabled': boolean;
  'custom-providers-enabled': boolean;
  'magic-mcp-enabled': boolean;
  'callbacks-enabled': boolean;
  'identity-management': boolean;
  'portals-access': boolean;
  'skills-enabled': boolean;
  'assistant-enabled': boolean;
  'advanced-security-management-enabled': boolean;
  'networking-enabled': boolean;

  'paid-oauth-import': boolean;
  'paid-oauth-export': boolean;
  'paid-callbacks': boolean;
  'paid-custom-providers': boolean;
  'paid-custom-docker-providers': boolean;
  'paid-identity': boolean;
  'paid-advanced-security': boolean;
  'paid-advanced-roles': boolean;
  'paid-audit-logs': boolean;
  'paid-magic-mcp-groups': boolean;
  'paid-sso-tenants': boolean;
  'paid-portals': boolean;
  'paid-key-providers': boolean;
  'paid-networking': boolean;
  'paid-network-ip-access': boolean;
  'paid-advanced-org-management': boolean;
};

export let defaultFlags: Flags = {
  'test-flag': false,

  'metorial-gateway-enabled': false,
  // Self-hosting has no way to run `setFlagProvider` (the only override for
  // this file's defaults - nothing in this repository ever calls it), so a
  // fresh self-hosted install could never create a custom/remote MCP server
  // even though the feature and its UI ship in this repo and doc'd in
  // self-hosting.md. Documented "Provider OAuth (bring your own app)" flow
  // depends on it: without a Provider record, there is nothing to attach
  // OAuth credentials to. See self-hosting-evidence/SELF-HOSTING-NOTES.md.
  'custom-providers-enabled': true,
  'magic-mcp-enabled': false,
  'callbacks-enabled': false,
  'portals-access': false,
  'identity-management': false,
  'skills-enabled': false,
  'assistant-enabled': false,
  'advanced-security-management-enabled': false,
  'networking-enabled': false,

  'paid-oauth-import': true,
  'paid-oauth-export': true,
  'paid-callbacks': true,
  'paid-custom-providers': true,
  'paid-custom-docker-providers': true,
  'paid-identity': true,
  'paid-advanced-security': true,
  'paid-advanced-roles': true,
  'paid-audit-logs': true,
  'paid-magic-mcp-groups': true,
  'paid-sso-tenants': true,
  'paid-portals': true,
  'paid-key-providers': true,
  'paid-networking': true,
  'paid-network-ip-access': true,
  'paid-advanced-org-management': true
};

export type FlagProviderParams = {
  organization: Organization;
  user?: User;
  machineAccess?: MachineAccess;
};
let flagProviderRef = { current: async (params: FlagProviderParams) => defaultFlags };

export let setFlagProvider = (provider: (params: FlagProviderParams) => Promise<Flags>) => {
  flagProviderRef.current = provider;
};

export let getFlags = (params: FlagProviderParams): Promise<Flags> => {
  return flagProviderRef.current(params);
};
