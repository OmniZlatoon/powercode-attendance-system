module.exports = {
  preset: '@react-native/jest-preset',
  moduleNameMapper: {
    '^@env$': '<rootDir>/src/config/test-env.ts',
    '^@react-native-vector-icons/material-icons/static$':
      '<rootDir>/src/config/test-material-icons.tsx',
  },
};
