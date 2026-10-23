// Safari can leave a message pending when an installed extension is replaced.
// Bound every async boundary so one old request cannot stop photo polling.
globalThis.WorkGlassAsync = {
  within(operation, milliseconds, message) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(message)), milliseconds);
      Promise.resolve().then(operation).then(
        value => { clearTimeout(timer); resolve(value); },
        error => { clearTimeout(timer); reject(error); },
      );
    });
  },
};
