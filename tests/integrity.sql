-- Used only in the disposable Compose project, after its first application.
-- Every attempted change must fail with the specified PostgreSQL condition.
DO $$
BEGIN
    BEGIN
        INSERT INTO users (email, password_hash, role)
            SELECT upper(email), password_hash, role FROM users LIMIT 1;
        RAISE EXCEPTION 'Case-insensitive email uniqueness missing';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        INSERT INTO applications (job_id, candidate_id, cover_letter)
            SELECT job_id, candidate_id, cover_letter FROM applications;
        RAISE EXCEPTION 'Duplicate application accepted';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        UPDATE jobs SET employer_id = -1;
        RAISE EXCEPTION 'Missing employer reference accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    BEGIN
        UPDATE applications SET job_id = -1;
        RAISE EXCEPTION 'Missing job reference accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    BEGIN
        UPDATE applications SET candidate_id = -1;
        RAISE EXCEPTION 'Missing candidate reference accepted';
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;
    BEGIN
        UPDATE applications SET status = 'Unknown';
        RAISE EXCEPTION 'Unknown application status accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
END;
$$;
