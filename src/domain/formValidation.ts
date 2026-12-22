import { CAPPING_FIELDS, CAPPING_NAMES, PREFORM_FIELDS, PREFORM_NAMES } from './fields';
import { isValidLabelField, isValidPreformField } from './fieldFormat';

/** First problem found in a form: the message for the user and, if it is a field, its key (to focus it). */
export interface FormProblem {
  message: string;
  field?: string;
}

/** What the operator filled in the packaging and capping form. */
export interface CappingForm {
  labelValues: Record<string, string>;
  processDate: string;
  cappingTime: string;
  isAromaOk: boolean | null;
  isAppearanceOk: boolean | null;
  shift: string;
  operator: string;
}

/** What the operator filled in the preform form. */
export interface PreformForm {
  values: Record<string, string>;
  operator: string;
  shift: string;
  productFormat: string;
  inspection: string | null;
}

/** Null when the capping form can be saved. */
export function firstCappingProblem(form: CappingForm): FormProblem | null {
  const badField = CAPPING_FIELDS.find(k => !isValidLabelField(k, (form.labelValues[k] ?? '').trim()));
  if (badField) return { message: `Completa o corrige ${CAPPING_NAMES[badField]}.`, field: badField };
  const missing =
    !form.processDate ? 'Falta la fecha del proceso.'
      : !form.cappingTime ? 'Falta la hora del tapado.'
        : form.isAromaOk === null ? 'Indica si el aroma es correcto.'
          : form.isAppearanceOk === null ? 'Indica si la apariencia es correcta.'
            : !form.shift ? 'Elige el turno.'
              : !form.operator.trim() ? 'Escribe el nombre del operario.'
                : null;
  return missing ? { message: missing } : null;
}

/** Null when the preform form can be saved. */
export function firstPreformProblem(form: PreformForm): FormProblem | null {
  const badField = PREFORM_FIELDS.find(k => !isValidPreformField(k, (form.values[k] ?? '').trim()));
  if (badField) return { message: `Corrige ${PREFORM_NAMES[badField]}.`, field: badField };
  const missing =
    !form.operator.trim() ? 'Elige el operador.'
      : !form.shift ? 'Elige el turno.'
        : !form.productFormat ? 'Elige el formato a producir.'
          : form.inspection === null ? 'Indica la prueba de inspección.'
            : null;
  return missing ? { message: missing } : null;
}
