import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';

// electron-installer-* expects icons as a size→path object ("16x16" → hicolor dir).
const linuxIcons = Object.fromEntries(
  [16, 24, 32, 48, 64, 128, 256, 512].map((s) => [
    `${s}x${s}`,
    `build/icons/${s}x${s}.png`,
  ]),
);

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    executableName: 'focus-router',
    icon: 'build/icons/icon',
    extraResource: [
      './src/install/install.sh',
      './src/install/install.ps1',
      './build/icons',
    ],
  },
  rebuildConfig: {},
  makers: [
    new MakerSquirrel({
      options: {
        setupIcon: './build/icons/icon.ico',
      },
    }),
    new MakerZIP({}, ['darwin', 'linux', 'win32']),
    new MakerRpm({
      options: {
        maintainer: 'Brown-Sage <luckytak60@gmail.com>',
        homepage: 'https://github.com/Brown-Sage/focus-router',
        categories: ['Utility', 'Network'],
        icon: linuxIcons,
      },
    }),
    new MakerDeb({
      options: {
        maintainer: 'Brown-Sage <luckytak60@gmail.com>',
        homepage: 'https://github.com/Brown-Sage/focus-router',
        categories: ['Utility', 'Network'],
        icon: linuxIcons,
      },
    }),
  ],
  plugins: [
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main.ts',
          config: 'vite.main.config.ts',
          target: 'main',
        },
        {
          entry: 'src/preload.ts',
          config: 'vite.preload.config.ts',
          target: 'preload',
        },
        {
          entry: 'src/helper/helper.ts',
          config: 'vite.helper.config.ts',
          target: 'main',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
