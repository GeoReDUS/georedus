import { DEFAULT_CLASSIFICATION_K } from './consts'

type ClassificationMethodType = 'naturalBreaks' | 'quantile' | 'equalIntervals'

type ClassificationMethodInput =
  | ClassificationMethodType
  | { type: ClassificationMethodType; k?: number }
  | { type: 'custom'; breaks: number[]; labels?: string[] }

type ClassificationMethod =
  | { type: ClassificationMethodType; k: number }
  | { type: 'custom'; breaks: number[]; labels?: string[] }

type ContinuousSpecBase = {
  valueKey: string
  values: string | number[] | { value: number }[]
  numberFormat?: any
  //
  // When omitted, radius varies linearly (proportional symbols)
  //
  classificationMethod?: ClassificationMethod
  // to be implemented:
  // legend?: {
  //   format: { [key: string]: any }
  // }
}

export type StyleSpec = {
  color?: string
  radius?: ContinuousSpecBase & {}

  // color?: string | ContinuousSpecBase & {
  //   colorScheme?: // sequential
  //   | 'schemeBlues'
  //     | 'schemeGreens'
  //     | 'schemeGreys'
  //     | 'schemeOranges'
  //     | 'schemePurples'
  //     | 'schemeReds'
  //     | 'schemeBuGn'
  //     | 'schemeBuPu'
  //     | 'schemeGnBu'
  //     | 'schemeOrRd'
  //     | 'schemePuBuGn'
  //     | 'schemePuBu'
  //     | 'schemePuRd'
  //     | 'schemeRdPu'
  //     | 'schemeYlGnBu'
  //     | 'schemeYlGn'
  //     | 'schemeYlOrBr'
  //     | 'schemeYlOrRd'

  //     // diverging:
  //     | 'schemeBrBG'
  //     | 'schemePRGn'
  //     | 'schemePiYG'
  //     | 'schemePuOr'
  //     | 'schemeRdBu'
  //     | 'schemeRdGy'
  //     | 'schemeRdYlBu'
  //     | 'schemeRdYlGn'
  //     | 'schemeSpectral'

  //     // custom
  //     | string[]
  // }
}

export type StyleSpecInput =
  | string
  | null
  | undefined
  | (Omit<StyleSpec, 'radius'> & {
      radius?: Omit<ContinuousSpecBase, 'classificationMethod'> & {
        classificationMethod?: ClassificationMethodInput
      }
    })

export const DEFAULT_COLOR_SCHEME_ID = 'schemeOrRd'

function _parseClassificationMethod(
  input?: ClassificationMethodInput,
): ClassificationMethod | undefined {
  if (!input) {
    return undefined
  }

  if (typeof input === 'string') {
    return { type: input, k: DEFAULT_CLASSIFICATION_K }
  }

  if (input.type === 'custom') {
    return input
  }

  return {
    ...input,
    k: typeof input.k === 'number' ? input.k : DEFAULT_CLASSIFICATION_K,
  }
}

export function parseStyleSpec(styleInput: StyleSpecInput): StyleSpec {
  if (!styleInput) {
    return {}
  }

  if (typeof styleInput === 'string') {
    //
    // Invalid JSON in the spreadsheet cell reaches here as a string
    // (strAutoCast silently falls back to the raw string)
    //
    if (styleInput.trim().startsWith('{')) {
      console.error(
        'vector_point_continuous: style is not valid JSON, ignoring it',
        styleInput,
      )
      return {}
    }

    return { color: styleInput }
  }

  return {
    ...styleInput,
    radius: styleInput.radius
      ? {
          ...styleInput.radius,
          classificationMethod: _parseClassificationMethod(
            styleInput.radius.classificationMethod,
          ),
        }
      : undefined,
  }
}
