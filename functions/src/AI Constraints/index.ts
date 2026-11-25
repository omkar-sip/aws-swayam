import { FOOD_LABEL_CONSTRAINTS } from './foodLabelConstraints.js'
import { LAB_REPORT_CONSTRAINTS } from './labReportConstraints.js'
import { PRESCRIPTION_CONSTRAINTS } from './prescriptionConstraints.js'

export type DocumentAnalysisMode = 'prescription' | 'lab' | 'food'

export function getConstraintsForMode(mode: DocumentAnalysisMode): string {
  if (mode === 'food') return FOOD_LABEL_CONSTRAINTS
  if (mode === 'lab') return LAB_REPORT_CONSTRAINTS
  return PRESCRIPTION_CONSTRAINTS
}

