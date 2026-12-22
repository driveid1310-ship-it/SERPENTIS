const React = require('react');

const createMock = (name) => {
  const Comp = ({ children, ...props }) => React.createElement(name, props, children);
  Comp.displayName = name;
  return Comp;
};

module.exports = {
  __esModule: true,
  default: createMock('Svg'),
  Svg: createMock('Svg'),
  Path: createMock('Path'),
  Circle: createMock('Circle'),
  Rect: createMock('Rect'),
  Line: createMock('Line'),
  Polyline: createMock('Polyline'),
  Polygon: createMock('Polygon'),
  G: createMock('G'),
};

