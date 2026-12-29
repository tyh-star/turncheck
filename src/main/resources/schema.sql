create table if not exists inspection (
    id            int primary key,
    property      varchar(300),
    move_in_date  date,
    move_out_date date,
    source_file   varchar(300),
    imported_at   timestamp with time zone not null,
    finalized_at  timestamp with time zone
);

create table if not exists item (
    id           bigint generated always as identity primary key,
    number       int           not null unique,
    room         varchar(200)  not null,
    room_order   int           not null,
    name         varchar(300)  not null,
    age          varchar(300)  not null default '',
    in_rating    int check (in_rating between 1 and 5),
    in_note      varchar(2000) not null default '',
    out_status   varchar(20)   not null default 'NOT_ENTERED',
    out_rating   int check (out_rating between 1 and 5),
    out_note     varchar(2000) not null default '',
    out_saved_at timestamp with time zone,
    added_by_hand boolean      not null default false
);

create table if not exists photo (
    id         varchar(36) primary key,
    item_id    bigint      not null references item (id) on delete cascade,
    phase      varchar(10) not null,
    width      int         not null,
    height     int         not null,
    stand_in   boolean     not null default false,
    created_at timestamp with time zone not null
);
alter table photo add column if not exists stand_in boolean default false not null;

-- One row per finished AI step: what the two readings add up to. Older rows are kept with active = false.
create table if not exists suggestion (
    id             bigint generated always as identity primary key,
    item_id        bigint        not null references item (id) on delete cascade,
    fingerprint    varchar(64)   not null,
    job            varchar(30)   not null,
    status         varchar(30)   not null,
    label          varchar(30),
    message        varchar(2000),
    model          varchar(200),
    prompt_version varchar(20)   not null,
    active         boolean       not null,
    created_at     timestamp with time zone not null
);

-- What each of the two independent readings said.
create table if not exists reading (
    id            bigint generated always as identity primary key,
    suggestion_id bigint      not null references suggestion (id) on delete cascade,
    number        int         not null,
    status        varchar(30) not null,
    label         varchar(30),
    reason        clob,
    quotes        clob        not null,
    message       varchar(2000),
    model         varchar(200)
);

-- Every answer the AI gave, passed or rejected, exactly as it was returned.
create table if not exists ai_attempt (
    id            bigint generated always as identity primary key,
    reading_id    bigint      not null references reading (id) on delete cascade,
    number        int         not null,
    outcome       varchar(20) not null,
    raw_output    clob        not null,
    stop_reason   varchar(100),
    model         varchar(200),
    failures      clob        not null
);

-- What a person decided, next to what the AI had suggested at that moment. History is kept.
create table if not exists decision (
    id            bigint generated always as identity primary key,
    item_id       bigint      not null references item (id) on delete cascade,
    suggestion_id bigint references suggestion (id),
    ai_label      varchar(30),
    final_label   varchar(30) not null,
    note          varchar(2000) not null default '',
    active        boolean     not null,
    decided_at    timestamp with time zone not null
);
