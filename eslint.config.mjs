import { mobile } from '@danbro96/lupira-config-eslint';

export default mobile({
  tsconfigRootDir: import.meta.dirname,
  domainImportsGenerated: true,
  layers: [{ name: 'debug', pattern: 'src/debug/**', imports: ['domain'], importedBy: ['data', 'sync', 'state', 'ui'] }],
});
