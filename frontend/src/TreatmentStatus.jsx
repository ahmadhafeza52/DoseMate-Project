import { t } from './i18n'
export default function TreatmentStatus({ active }) {
  return (
    <span className={active ? 'treatment-status active' : 'treatment-status'}>
      {active ? t("טיפול פעיל") : t("טיפול לא פעיל")}
    </span>
  )
}
