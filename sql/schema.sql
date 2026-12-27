CREATE TABLE IF NOT EXISTS settings (
    id TINYINT PRIMARY KEY CHECK (id = 1),
    client_limit SMALLINT UNSIGNED NOT NULL CHECK (client_limit > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS profiles (
    id VARCHAR(40) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    name_key VARCHAR(100) COLLATE utf8mb4_bin NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS managers (
    id VARCHAR(40) PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    profile_id VARCHAR(40) NOT NULL,
    CONSTRAINT managers_profile FOREIGN KEY (profile_id) REFERENCES profiles(id),
    UNIQUE KEY manager_profile_pair (id, profile_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS clients (
    id VARCHAR(40) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    legal_form VARCHAR(60) NOT NULL,
    profile_id VARCHAR(40) NOT NULL,
    manager_id VARCHAR(40) NOT NULL,
    CONSTRAINT clients_profile FOREIGN KEY (profile_id) REFERENCES profiles(id),
    CONSTRAINT clients_manager_profile FOREIGN KEY (manager_id, profile_id)
        REFERENCES managers(id, profile_id) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB;
