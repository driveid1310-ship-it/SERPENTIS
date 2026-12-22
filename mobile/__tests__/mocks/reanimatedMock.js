const React = require('react');

const View = ({ children, ...props }) => React.createElement('AnimatedView', props, children);

const createLayoutAnim = () => {
  const anim = {
    delay: () => anim,
    duration: () => anim,
    springify: () => anim,
  };
  return anim;
};

module.exports = {
  __esModule: true,
  default: {
    View,
    Text: ({ children, ...props }) => React.createElement('AnimatedText', props, children),
    createAnimatedComponent: (c) => c,
  },
  useSharedValue: (v) => ({ value: v }),
  useAnimatedStyle: (fn) => fn(),
  withTiming: (v) => v,
  withSpring: (v) => v,
  withRepeat: (v) => v,
  withSequence: (...args) => args[0],
  withDelay: (_, v) => v,
  Easing: {
    out: () => (x) => x,
    inOut: () => (x) => x,
    exp: (x) => x,
    sin: (x) => x,
  },
  FadeIn: createLayoutAnim(),
  FadeInUp: createLayoutAnim(),
  ZoomIn: createLayoutAnim(),
};
