-- Connect with psql:   docker compose exec db psql -U etna-admin
-- psql commands (not SQL): \l databases, \c <db> connect, \dt tables, \d <table> describe, \q quit

-- Where am I ?
SELECT current_database(), current_user;

-- Create a database

-- SHOW DATABASES;      -- fails: MySQL only
SELECT datname FROM pg_database;

CREATE DATABASE workshop;

-- USE workshop;        -- fails: MySQL only
-- psql: \c workshop
-- DataGrip: open a console on the workshop database (F4)
SELECT current_database();

-- Create a table

CREATE TABLE IF NOT EXISTS users(
    id INT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    age INT
);

-- SHOW TABLES;         -- fails: MySQL only
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';

-- Insert rows

INSERT INTO users (id, name, age) VALUES (1, 'jean', 25);
INSERT INTO users (id, name, age) VALUES (2, 'marc', 23);

SELECT * FROM users;

-- Break the rules

-- INSERT INTO users (id, name, age) VALUES (2, 'paul', 30);         -- fails: duplicate key
-- INSERT INTO users (id, age) VALUES (4, 30);                       -- fails: name is NOT NULL
-- INSERT INTO users (id, name, age) VALUES (4, 'paul', 'thirty');   -- fails: age is an INT

-- Read rows

SELECT name FROM users WHERE age > 24;

SELECT * FROM users ORDER BY age;

-- Update rows

UPDATE users SET age = 26 WHERE name = 'jean';

SELECT * FROM users;

-- Delete rows

DELETE FROM users WHERE id IN (1);

SELECT * FROM users;

-- Insert several rows

INSERT INTO users (id, name, age) VALUES
(1, 'jean', 25),
(3, 'augustin', 31);

SELECT * FROM users;

-- Forget the WHERE (never do it on a real database)

UPDATE users SET age = 0;

SELECT * FROM users;

-- Remove everything

DROP TABLE IF EXISTS users;

-- DROP DATABASE IF EXISTS workshop;   -- fails: cannot drop the currently open database
-- psql: \c etna-admin
-- DataGrip: go back on the console of the etna-admin database
DROP DATABASE IF EXISTS workshop;

SELECT datname FROM pg_database;
