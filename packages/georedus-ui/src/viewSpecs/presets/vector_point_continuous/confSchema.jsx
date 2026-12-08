import { CLASSIFICATION_METHOD_LABELS, CONTINUOUS } from './consts'

const _option = (value) => ({
  value,
  label: CLASSIFICATION_METHOD_LABELS[value],
})

export function confSchema(viewSpec, allViewSpecs, context) {
  const radius = viewSpec.style?.radius

  //
  // Without a valueKey the radius is fixed: nothing to configure
  //
  if (!radius?.valueKey) {
    return undefined
  }

  const specType = radius.classificationMethod?.type

  return {
    style: {
      classificationMethodType: {
        label: 'Método de classificação',
        type: 'select',
        clearable: false,
        defaultValue: specType || CONTINUOUS,
        options: [
          _option(CONTINUOUS),
          _option('naturalBreaks'),
          _option('quantile'),
          //
          // Custom breaks are only available if defined in the spec
          //
          ...(specType === 'custom' ? [_option('custom')] : []),
        ],
      },
    },
  }
}
