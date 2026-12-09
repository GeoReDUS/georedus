import { STORYBOOK_MAIN } from '@orioro/dev/react'

export default {
  ...STORYBOOK_MAIN,
  staticDirs: [
    '../public',
    { from: '../public/georedus', to: '/' },
  ],
}
