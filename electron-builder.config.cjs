// Without an Apple Developer certificate the app is signed ad hoc, which Apple
// silicon requires at the very least. With CSC_LINK set it is signed properly,
// and notarized when the APPLE_* variables are there too.
const signed = Boolean(process.env.CSC_LINK)

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.kursatkaankara.remakevideo',
  productName: 'RemakeVideo',
  directories: { output: 'dist', buildResources: 'build' },
  files: ['out/**', 'package.json'],
  // Native code cannot be loaded from inside the archive.
  asarUnpack: ['node_modules/sherpa-onnx-*/**'],
  extraResources: [
    { from: 'vendor/darwin-${arch}', to: 'bin' },
    { from: 'THIRD-PARTY.md', to: 'THIRD-PARTY.md' },
    { from: 'LICENSE', to: 'LICENSE' }
  ],
  electronLanguages: ['tr', 'en'],
  artifactName: '${productName}-${version}-${arch}.${ext}',
  mac: {
    category: 'public.app-category.education',
    icon: 'build/icon.png',
    target: ['dmg', 'zip'],
    minimumSystemVersion: '13.0',
    ...(signed ? { hardenedRuntime: true, notarize: Boolean(process.env.APPLE_API_KEY || process.env.APPLE_ID) } : { identity: '-', hardenedRuntime: false })
  },
  dmg: { title: 'RemakeVideo' },
  publish: null
}
