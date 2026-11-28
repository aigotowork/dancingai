export const domains = Object.freeze({
  'account-workbench': ['A1', 'A2', 'A3', 'W1', 'W2', 'W3', 'O1', 'O2'],
  'built-in-feedback': ['F1', 'F2', 'F4', 'F5', 'F6', 'F7'],
  'public-window': ['B1'],
  'extension-external': ['E2', 'I4'],
});
export const baseline = ['F3', 'E1', 'I1', 'I2', 'I3'];
export const requiredJourneys = Object.freeze([...baseline, ...Object.values(domains).flat()].sort());
