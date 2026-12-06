// Shim de react-native-background-actions para web: no-op.
const noop = async () => {};

const BackgroundService = {
  start: noop,
  stop: noop,
  updateNotification: noop,
  isRunning: () => false,
};

export default BackgroundService;
