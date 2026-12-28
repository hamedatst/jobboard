export interface AuthFlowNavigationState {
  from?: string;
  fromSearch?: string;
  reason?: "auth_required";
  registeredEmail?: string;
  registeredRole?: string;
  loggedOut?: boolean;
}
