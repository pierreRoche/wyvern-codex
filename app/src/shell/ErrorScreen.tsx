import { IncompatibleGameDb, MissingGameDb } from "../data/gameDb";
import { useI18n } from "../i18n";

export function ErrorScreen({ error }: { error: Error }) {
  const { t } = useI18n();
  const e = t.common.errorScreen;
  let title = e.unexpected;
  let message = error.message;
  if (error instanceof MissingGameDb) {
    title = e.missingTitle;
    message = e.missing(error.path);
  } else if (error instanceof IncompatibleGameDb) {
    title = e.incompatibleTitle;
    message = e.incompatible(error.found ?? e.unknownSchema, error.expected);
  }
  return (
    <div className="error-screen" data-testid="error-screen" role="alert">
      <h2>{title}</h2>
      <p data-testid="error-message">{message}</p>
    </div>
  );
}
