module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/src/config/jest-native-mocks.js'],
  moduleNameMapper: {
    '^@env$': '<rootDir>/src/config/test-env.ts',
    '^@react-native-vector-icons/material-icons/static$':
      '<rootDir>/src/config/test-material-icons.tsx',
  },
};
