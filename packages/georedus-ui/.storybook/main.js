import { STORYBOOK_MAIN } from '@orioro/dev/react'

export default {
  ...STORYBOOK_MAIN,
  staticDirs: [
    '../public',
    // GitHub Pages serve o Storybook em /georedus/, então os caminhos absolutos
    // "/georedus/..." usados nos componentes (iguais aos de produção) apontam
    // para a raiz do build. Copiamos public/georedus também para a raiz.
    { from: '../public/georedus', to: '/' },
  ],
}
