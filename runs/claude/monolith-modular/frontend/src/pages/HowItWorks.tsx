import { useId } from 'react';

import styles from './HowItWorks.module.css';

interface Step {
  title: string;
  text: string;
}

interface Audience {
  title: string;
  steps: readonly Step[];
}

const AUDIENCES: readonly Audience[] = [
  {
    title: 'For candidates',
    steps: [
      {
        title: 'Search open jobs',
        text: 'Filter published openings by keywords, location, work mode and employment type.',
      },
      {
        title: 'Apply online',
        text: 'Send a cover letter and, if you like, a link to your résumé.',
      },
      {
        title: 'Follow your applications',
        text: 'See in My applications when an employer has reviewed or declined an application.',
      },
    ],
  },
  {
    title: 'For employers',
    steps: [
      {
        title: 'Post a job',
        text: 'Your opening appears in the public job search as soon as you publish it.',
      },
      {
        title: 'Review applicants',
        text: 'Read the cover letter and résumé link of every candidate who applied.',
      },
      {
        title: 'Keep candidates informed',
        text: 'Mark applications as reviewed or rejected, and close a job once it is filled.',
      },
    ],
  },
];

function AudienceCard({ audience }: { audience: Audience }) {
  const headingId = useId();
  return (
    <section className={styles.card} aria-labelledby={headingId}>
      <h3 id={headingId} className={styles.cardTitle}>
        {audience.title}
      </h3>
      <ol className={styles.steps}>
        {audience.steps.map((step, index) => (
          <li key={step.title} className={styles.step}>
            {/* Decorative: the ordered list already conveys the sequence. */}
            <span className={styles.number} aria-hidden="true">
              {index + 1}
            </span>
            <span className={styles.stepTitle}>{step.title}</span>
            <span className={styles.stepText}>{step.text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The home page's overview of the candidate and employer workflows. */
export function HowItWorks() {
  const headingId = useId();
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.heading}>
        How JobBoard works
      </h2>
      <div className={styles.audiences}>
        {AUDIENCES.map((audience) => (
          <AudienceCard key={audience.title} audience={audience} />
        ))}
      </div>
    </section>
  );
}
