// Safari 15.0-15.3 non ha .at()
if (!Array.prototype.at) Object.defineProperty(Array.prototype, 'at', {
  configurable: true, writable: true,
  value(this: unknown[], i: number) { return this[i < 0 ? this.length + i : i] },
})
export {}
