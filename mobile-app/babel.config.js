module.exports = function (api) {
  api.cache(false);
  return {
    presets: ['module:@react-native/babel-preset'],
    plugins:
      process.env.NODE_ENV === 'test'
        ? []
        : [
            [
              'module:react-native-dotenv',
              {
                allowUndefined: true,
                allowlist: ['MOBILE_API_ORIGIN'],
                path: '.env',
                quiet: true,
              },
            ],
          ],
  };
};
