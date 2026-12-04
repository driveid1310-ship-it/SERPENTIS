const React = require('react');

const iconCache = {};

module.exports = new Proxy(
  { __esModule: true },
  {
    get(target, prop) {
      if (prop in target) {
        return target[prop];
      }
      if (typeof prop !== 'string') {
        return undefined;
      }
      if (!iconCache[prop]) {
        const IconMock = ({ size = 20, color = '#000', ...props }) =>
          React.createElement('LucideIcon', { name: prop, size, color, ...props });
        IconMock.displayName = `Lucide(${prop})`;
        iconCache[prop] = IconMock;
      }
      return iconCache[prop];
    },
  },
);

