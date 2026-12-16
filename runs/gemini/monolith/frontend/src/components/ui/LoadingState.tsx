import { Card } from "./Card";
import { Spinner } from "./Spinner";
import styles from "./LoadingState.module.css";

export interface LoadingStateProps {
  label: string;
  message: string;
}

export function LoadingState({ label, message }: LoadingStateProps) {
  return (
    <Card aria-busy="true">
      <div className={styles.body}>
        <Spinner label={label} />
        <span>{message}</span>
      </div>
    </Card>
  );
}
