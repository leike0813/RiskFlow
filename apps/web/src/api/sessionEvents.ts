export const SESSION_REQUIRED_EVENT = "riskflow-session-required";
export const notifySessionRequired = (status: number): void => {
  if (
    status === 401 &&
    typeof window !== "undefined" &&
    !window.location.pathname.startsWith("/login")
  )
    window.dispatchEvent(new Event(SESSION_REQUIRED_EVENT));
};
