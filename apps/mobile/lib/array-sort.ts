// Adds Array.prototype.toSorted, which the phone's JavaScript engine (Hermes) lacks. Node and
// browsers have it, so neither tests nor a browser show the gap. The shared rules use it too.

function toSorted<T>(this: ArrayLike<T>, compare?: (a: T, b: T) => number): T[] {
  // oxlint-disable-next-line unicorn/no-array-sort -- sorts a copy
  return Array.from(this).sort(compare);
}

if (!("toSorted" in Array.prototype)) {
  // oxlint-disable-next-line no-extend-native -- the standard method, only where it is missing
  Object.defineProperty(Array.prototype, "toSorted", {
    configurable: true,
    writable: true,
    value: toSorted,
  });
}
