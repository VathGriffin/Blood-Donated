// sanitize-html's parser (htmlparser2 and its dom* / entities helpers) ships only as ES modules.
// Node loads them fine at runtime, but Jest on Node < 24.9 cannot `require` ES modules, so these
// packages — and only these — are converted to CommonJS for the tests. Our own code is not transformed.
const ESM_PACKAGES = ['htmlparser2', 'domhandler', 'domutils', 'dom-serializer', 'entities', 'domelementtype'];
const pkgs = ESM_PACKAGES.join('|');

module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  testTimeout: 30000,
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  transform: {
    [`/node_modules/(${pkgs})/.+\\.js$`]: ['babel-jest', { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-export-namespace-from', '@babel/plugin-transform-modules-commonjs'] }],
  },
  transformIgnorePatterns: [`/node_modules/(?!(${pkgs})/)`],
};
