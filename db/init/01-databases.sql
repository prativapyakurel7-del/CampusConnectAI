-- Database-per-service pattern.
-- Each microservice owns its own logical database on the shared Postgres instance.
CREATE DATABASE users_db;
CREATE DATABASE courses_db;
CREATE DATABASE events_db;
CREATE DATABASE notifications_db;
CREATE DATABASE ai_db;
