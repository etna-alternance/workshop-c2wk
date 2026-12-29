# Cheat sheet for SQL

## PostgreSQL

### Preamble

SQL (Structured Query Language) is a domain-specific language used to manage
data, especially in a relational database management system. It's the same
language for every relational database: you describe what you want, and the
database finds how to do it.

[PostgreSQL](https://www.postgresql.org/) (or Postgres) is one of them, free
and open source, where the data is stored into tables, with columns that have
a type and rows that follow it. "Relational" because a table can point to
another one: an order keeps the id of its user, instead of copying his name and
his address, and a `JOIN` glues the two tables back together when we need both.

Why not simply keep the data into files (a CSV, a JSON) that our code reads
and writes ? It works until two programs write at the same time, until the file
is too big to be read entirely for finding one line, or until somebody writes
an age that is `thirty`: nothing checks the data, so every program has to do
it by itself. A database does it once for all of them: the rules (types,
mandatory columns, unique keys) are into the tables and they are applied
whatever the code that talks to it, many clients can write at the same time,
and it finds a row without reading everything. The price: a server to run, a
structure to define before the first row (changing it later costs), and a
language to learn. For the settings of a small script, a file is enough.

In this workshop we will launch a PostgreSQL with Docker, connect ourselves
with `psql` and with [DataGrip](https://www.jetbrains.com/datagrip/), and
learn the basic commands only with SQL: create a database and a table, insert,
read, update and delete rows, and remove everything at the end.

### Workshop

Let's look into the [Docker Hub page of Postgres](https://hub.docker.com/_/postgres),
the image needs at least a password into its environment, so let's write a
`compose.yml` file with our own user:

```yaml
services:
  db:
    image: postgres:18
    environment:
      POSTGRES_USER: etna-admin
      POSTGRES_PASSWORD: etna-password
    ports:
      - "127.0.0.1:5432:5432"
```

- `POSTGRES_USER` and `POSTGRES_PASSWORD`, the admin account created at the
  first launch.
- `5432`, the default port of PostgreSQL, we open it to connect DataGrip from
  our machine. With `127.0.0.1` only our machine can open it, not the whole
  network.

>[!WARNING]
>A password written in clear into a file, **ONLY IN LOCAL STATE**.

Now you can launch your PostgreSQL !

```shell
docker compose up -d
```

#### Connect with psql

PostgreSQL comes with its own client in command line, `psql`, it's already
into the container so let's open it with our user:

```shell
docker compose exec db psql -U etna-admin
```

```txt
psql (18.7 (Debian 18.7-1.pgdg13+5))
Type "help" for help.

etna-admin=#
```

The prompt tells into which database you are, here `etna-admin`. We never
created it: PostgreSQL creates by default a database with the same name as
the user. Let's check it with our first SQL query:

```sql
SELECT current_database(), current_user;
```

```txt
 current_database | current_user
------------------+--------------
 etna-admin       | etna-admin
(1 row)
```

>[!NOTE]
>`psql` also has its own commands, they start with a `\` and they are not SQL,
>they only work into `psql`:
>
> - `\l`, list the databases (`q` to leave the list if it takes the whole
>   screen).
> - `\c workshop`, connect to the `workshop` database.
> - `\dt`, list the tables.
> - `\d users`, describe the `users` table.
> - `\q`, quit.
>
> See more here: https://www.postgresql.org/docs/current/app-psql.html

We will do the rest of the workshop with DataGrip, you can leave `psql` with
`\q`.

#### Connect with DataGrip

DataGrip is the IDE of JetBrains made for the databases: one window to connect
to all of them, a query console with the completion, and the results into a
table.

>[!TIP]
>DataGrip is free for a non-commercial use. And with your academic email you can
>have a free student license for all the JetBrains IDEs, apply here:
>https://www.jetbrains.com/academy/student-pack/

Open DataGrip, and into the main menu go to `File` > `New` > `Data Source` and
select `PostgreSQL`. Fill the fields with the values of our `compose.yml`:

- `Host`: `localhost`
- `Port`: `5432`
- `Authentication`: `User & Password`
- `User`: `etna-admin`
- `Password`: `etna-password`
- `Database`: `etna-admin`

The `URL` field is filled by itself:

```txt
jdbc:postgresql://localhost:5432/etna-admin
```

If you see a `Download missing driver files` link at the bottom, click on it,
DataGrip needs the driver of PostgreSQL to talk to it. Then click on
`Test Connection`, and if it's green click on `OK`.

Our data source is now into the `Database Explorer` on the left. Select it and
press `F4` to open a query console, it's where we write our SQL. Write the
same query as into `psql`:

```sql
SELECT current_database(), current_user;
```

Put your cursor on it and press `Ctrl+Enter` to execute it, the result is
shown into a table under the console.

>[!NOTE]
>All the results of this workshop are shown as `psql` writes them, DataGrip
>shows exactly the same into its table.

#### Create a database

First, let's see which databases we have, they are into a table of PostgreSQL
that we can read with a simple `SELECT`:

```sql
SELECT datname FROM pg_database;
```

```txt
  datname
------------
 postgres
 etna-admin
 template1
 template0
(4 rows)
```

Our `etna-admin`, and 3 databases that PostgreSQL uses itself. Now let's
create our own:

```sql
CREATE DATABASE workshop;
```

```txt
CREATE DATABASE
```

>[!WARNING]
>If you come from MySQL, `SHOW DATABASES` and `USE workshop` don't exist here
>(`ERROR:  unrecognized configuration parameter "databases"` and
>`ERROR:  syntax error at or near "USE"`). With PostgreSQL a connection is
>bound to one database, so to change of database we change of connection.

Now we want to work into `workshop`, so let's change of connection:

- into `psql`, with `\c workshop`,
- into DataGrip, click on the `N of M` button next to the data source into
  the `Database Explorer`, check `workshop`, then select `workshop` into the
  tree and press `F4` to open a console on it.

You can check that you are into the right one with
`SELECT current_database();`.

#### Create a table

Now we can create a `users` table into the `workshop` database:

```sql
CREATE TABLE IF NOT EXISTS users(
    id INT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    age INT
);
```

```txt
CREATE TABLE
```

Let's decrypt it:

- `CREATE TABLE IF NOT EXISTS users`, create the table only if it doesn't
  exist yet, so we can launch the query twice without error.
- `id INT PRIMARY KEY`, a number that identifies each row, it must be unique
  and can't be empty.
- `name VARCHAR(255) NOT NULL`, a text of 255 chars maximum, mandatory.
- `age INT`, a number, optional.

Same as for the databases, the list of the tables is into a table too:

```sql
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public';
```

```txt
 table_name
------------
 users
(1 row)
```

>[!NOTE]
>`public` is the default schema, a kind of folder for the tables into a
>database. We will not overexplain the schemas, all our tables go into
>`public`.

#### Insert rows

Let's insert our first users, several rows with only one `INSERT`, separated
by commas:

```sql
INSERT INTO users (id, name, age) VALUES
(1, 'jean', 25),
(2, 'marc', 23),
(3, 'augustin', 31);
```

```txt
INSERT 0 3
```

We give the list of the columns, then the values in the same order. The texts
are between `'` and the numbers without.

And let's read them:

```sql
SELECT * FROM users;
```

```txt
 id |   name   | age
----+----------+-----
  1 | jean     |  25
  2 | marc     |  23
  3 | augustin |  31
(3 rows)
```

The `*` means all the columns.

#### Break the rules

This is the first reason to use a database: the table has rules, and it applies
them by itself. Let's try to break them. A user with an `id` that already
exists:

```sql
INSERT INTO users (id, name, age) VALUES (2, 'paul', 30);
```

```txt
ERROR:  duplicate key value violates unique constraint "users_pkey"
DETAIL:  Key (id)=(2) already exists.
```

A user without `name`:

```sql
INSERT INTO users (id, age) VALUES (4, 30);
```

```txt
ERROR:  null value in column "name" of relation "users" violates not-null constraint
DETAIL:  Failing row contains (4, null, 30).
```

And a text into a number:

```sql
INSERT INTO users (id, name, age) VALUES (4, 'paul', 'thirty');
```

```txt
ERROR:  invalid input syntax for type integer: "thirty"
LINE 1: ...ERT INTO users (id, name, age) VALUES (4, 'paul', 'thirty');
                                                             ^
```

The 3 are refused, the database protects its data by itself, whatever the
code that talks to it: with a JSON file, none of them would have been noticed.

#### Read rows

`SELECT` can do much more than `*`. Only the `name` of the users older than
`24`:

```sql
SELECT name FROM users WHERE age > 24;
```

```txt
   name
----------
 jean
 augustin
(2 rows)
```

And all the users sorted by `age`:

```sql
SELECT * FROM users ORDER BY age;
```

```txt
 id |   name   | age
----+----------+-----
  2 | marc     |  23
  1 | jean     |  25
  3 | augustin |  31
(3 rows)
```

- `WHERE`, the condition that a row must respect to be in the result.
- `ORDER BY`, the column used to sort, add `DESC` after it for the reverse
  order.

That's the second reason: we say what we want, and the database finds how to
get it, even with millions of rows.

#### Update rows

`jean` is one year older, let's change the age:

```sql
UPDATE users SET age = 26 WHERE name = 'jean';
```

```txt
UPDATE 1
```

```sql
SELECT * FROM users;
```

```txt
 id |   name   | age
----+----------+-----
  2 | marc     |  23
  3 | augustin |  31
  1 | jean     |  26
(3 rows)
```

`SET` gives the new value and `WHERE` chooses the rows, `UPDATE 1` tells us
that one row was modified. Without an `ORDER BY` the rows come into any order,
here the updated row went at the end.

#### Delete rows

Same idea to delete, the `WHERE` chooses the rows to remove:

```sql
DELETE FROM users WHERE id IN (1);
```

```txt
DELETE 1
```

```sql
SELECT * FROM users;
```

```txt
 id |   name   | age
----+----------+-----
  2 | marc     |  23
  3 | augustin |  31
(2 rows)
```

`IN` takes a list, so `WHERE id IN (1, 2)` would remove both.

#### Forget the WHERE

Now let's do the classic mistake, an `UPDATE` without `WHERE`:

```sql
UPDATE users SET age = 0;
```

```txt
UPDATE 2
```

```sql
SELECT * FROM users;
```

```txt
 id |   name   | age
----+----------+-----
  2 | marc     |   0
  3 | augustin |   0
(2 rows)
```

No condition means all the rows, and there is no `CTRL+Z`.

>[!WARNING]
>This step is super important, always write the `WHERE` of an `UPDATE` or a
>`DELETE` first, and check it with a `SELECT` before. On a real database,
>**NEVER** launch them without.

#### Remove everything

To finish let's clean what we created, first the table:

```sql
DROP TABLE IF EXISTS users;
```

```txt
DROP TABLE
```

Then the database, from a console on `etna-admin` (or `\c etna-admin` into
`psql`), because we can't remove the database where we are
(`ERROR:  cannot drop the currently open database`):

```sql
DROP DATABASE IF EXISTS workshop;
```

```txt
DROP DATABASE
```

>[!WARNING]
>If you get `database "workshop" is being accessed by other users`, the console
>of `workshop` is still connected (DataGrip keeps it open), so close its
>connection with:
>
>```sql
>DROP DATABASE IF EXISTS workshop WITH (FORCE);
>```

You can check that it's gone with the list of the databases:

```sql
SELECT datname FROM pg_database;
```

And if `workshop` is not here anymore, just start again from
`CREATE DATABASE` !

>[!NOTE]
>When you are done, stop the containers to free their ports for the next
>workshop (`-v` also deletes the data):
>
>```shell
>docker compose down -v
>```
