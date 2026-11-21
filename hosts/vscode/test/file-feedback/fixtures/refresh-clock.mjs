/** Finite test host clock; an extra test field advances time before the real child receives each request. */
let now = 0;
Object.defineProperty(performance, 'now', {value: () => now});
process.on('message', value => {if (Number.isFinite(value?.testNow)) now = value.testNow;});
