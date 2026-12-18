-- 1단계-1: 책 스키마 (docs/db-schema.md 3장) + KDC 분류표
-- RLS와 권한은 다음 마이그레이션(0006)에서 켠다.
create type public.book_status   as enum ('READING','READY_TO_PASS','IN_TRANSIT','HOLDING','RETURNING','AT_HOME','ARCHIVED');
create type public.read_via      as enum ('CIRCULATION','SEPARATE');
create type public.register_mode as enum ('READ_NOW','ALREADY_READ','LEND_FIRST');  -- 책 등록 3가지 방식

create table public.books (
  id              bigint generated always as identity primary key,
  isbn            text,                    -- ISBN13
  title           text not null,
  author          text,
  publisher       text,
  cover_url       text,
  pub_date        date,
  page_count      int,
  description     text,
  kdc_code        text,                    -- 예: 813.7
  metadata_source text,                    -- 'library' | 'nl' | 'manual'
  metadata_raw    jsonb,
  enriched_at     timestamptz,             -- null이면 재시도 대상
  owner_id        uuid not null references public.members(id),
  holder_id       uuid not null references public.members(id),
  status          public.book_status not null,
  pass_to_id      uuid references public.members(id),
  created_by      uuid not null references public.members(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint pass_to_matches_status check (
    (status in ('READY_TO_PASS','IN_TRANSIT','RETURNING')) = (pass_to_id is not null)
  ),
  constraint returning_goes_to_owner check (status <> 'RETURNING' or pass_to_id = owner_id),
  constraint at_home_with_owner     check (status <> 'AT_HOME'   or holder_id  = owner_id)
);
create index books_isbn_idx on public.books (isbn);

create table public.requests (             -- 대기열
  book_id      bigint not null references public.books(id) on delete cascade,
  member_id    uuid   not null references public.members(id),
  requested_at timestamptz not null default now(),
  priority     int not null default 0,     -- 관리자 순서 조정용 (작을수록 앞)
  primary key (book_id, member_id)
);
create index requests_queue_idx on public.requests (book_id, priority, requested_at);

create table public.reads (                -- 완독 기록 (결산 원천). started_at 없음: 필요하면 events에서 계산
  book_id            bigint not null references public.books(id) on delete cascade,
  member_id          uuid   not null references public.members(id),
  via                public.read_via not null,
  finished_at        timestamptz not null default now(),
  finished_at_edited boolean not null default false,
  primary key (book_id, member_id)
);
create index reads_finished_at_idx on public.reads (finished_at);

create table public.events (               -- append only
  id         bigint generated always as identity primary key,
  book_id    bigint references public.books(id) on delete cascade,
  actor_id   uuid not null references public.members(id),
  type       text not null check (type in (
               'REGISTER','REQUEST','CANCEL','FINISH','HOLD','RECLAIM','SEND','RECEIVE',
               'SEPARATE_READ','FORCE_TRANSFER','REORDER','EDIT','ARCHIVE','UNDO','MEMBER_APPROVED')),
  from_id    uuid,
  to_id      uuid,
  payload    jsonb,
  created_at timestamptz not null default now()
);
create index events_book_idx on public.events (book_id, created_at);

create table public.book_genres (          -- KDC 계층 장르
  book_id bigint not null references public.books(id) on delete cascade,
  depth   int  not null check (depth between 1 and 3),
  code    text not null,
  name_ko text not null,
  name_en text not null,
  primary key (book_id, depth)
);

create table public.book_keywords (        -- 정보나루 키워드 + 멤버 태그
  book_id  bigint not null references public.books(id) on delete cascade,
  keyword  text not null,
  source   text not null check (source in ('library','member')),
  weight   real not null default 1,
  added_by uuid references public.members(id),
  primary key (book_id, keyword, source)
);

create table public.kdc_classes (          -- KDC 6판 류(1자리)·강(2자리) 이름표
  code    text primary key,
  name_ko text not null,
  name_en text not null
);

insert into public.kdc_classes (code, name_ko, name_en) values
('0','총류','General Works'),
('1','철학','Philosophy'),
('2','종교','Religion'),
('3','사회과학','Social Sciences'),
('4','자연과학','Natural Sciences'),
('5','기술과학','Technology'),
('6','예술','Arts'),
('7','언어','Language'),
('8','문학','Literature'),
('9','역사','History'),
('00','지식·학문 일반','Knowledge and Scholarship in General'),
('01','도서학·서지학','Bibliography'),
('02','문헌정보학','Library and Information Science'),
('03','백과사전','Encyclopedias'),
('04','강연집·수필집·연설문집','Collected Lectures, Essays and Speeches'),
('05','일반 연속간행물','General Periodicals'),
('06','일반 학회·단체·협회·기관','General Societies, Organizations and Institutions'),
('07','신문·언론·저널리즘','Newspapers and Journalism'),
('08','일반 전집·총서','General Collected Works and Series'),
('09','향토자료','Local Materials'),
('10','철학','Philosophy'),
('11','형이상학','Metaphysics'),
('12','인식론·인과론·인간학','Epistemology, Causation and Anthropology'),
('13','철학의 세부분야','Branches of Philosophy'),
('14','경학','Confucian Classics'),
('15','아시아(동양) 철학·사상','Asian (Eastern) Philosophy and Thought'),
('16','서양 철학','Western Philosophy'),
('17','논리학','Logic'),
('18','심리학','Psychology'),
('19','윤리학·도덕철학','Ethics and Moral Philosophy'),
('20','종교','Religion'),
('21','비교종교','Comparative Religion'),
('22','불교','Buddhism'),
('23','기독교','Christianity'),
('24','도교','Taoism'),
('25','천도교','Cheondoism'),
('26','신도','Shinto'),
('27','힌두교·브라만교','Hinduism and Brahmanism'),
('28','이슬람교(회교)','Islam'),
('29','기타 제종교','Other Religions'),
('30','사회과학','Social Sciences'),
('31','통계학','Statistics'),
('32','경제학','Economics'),
('33','사회학·사회문제','Sociology and Social Problems'),
('34','정치학','Political Science'),
('35','행정학','Public Administration'),
('36','법학','Law'),
('37','교육학','Education'),
('38','풍속·예절·민속학','Customs, Etiquette and Folklore'),
('39','국방·군사학','National Defense and Military Science'),
('40','자연과학','Natural Sciences'),
('41','수학','Mathematics'),
('42','물리학','Physics'),
('43','화학','Chemistry'),
('44','천문학','Astronomy'),
('45','지학','Earth Sciences'),
('46','광물학','Mineralogy'),
('47','생명과학','Life Sciences'),
('48','식물학','Botany'),
('49','동물학','Zoology'),
('50','기술과학','Technology'),
('51','의학','Medicine'),
('52','농업·농학','Agriculture'),
('53','공학·공업일반','Engineering and Industry in General'),
('54','건축공학','Architectural Engineering'),
('55','기계공학','Mechanical Engineering'),
('56','전기공학·전자공학','Electrical and Electronic Engineering'),
('57','화학공학','Chemical Engineering'),
('58','제조업','Manufacturing'),
('59','생활과학','Domestic Science and Home Life'),
('60','예술','Arts'),
('61','(미지정)','(unassigned)'),
('62','조각·조형예술','Sculpture and Plastic Arts'),
('63','공예·장식미술','Crafts and Decorative Arts'),
('64','서예','Calligraphy'),
('65','회화·도화','Painting and Drawing'),
('66','사진예술','Photography'),
('67','음악','Music'),
('68','공연예술·매체예술','Performing and Media Arts'),
('69','오락·스포츠','Recreation and Sports'),
('70','언어','Language'),
('71','한국어','Korean'),
('72','중국어','Chinese'),
('73','일본어 및 기타 아시아 제어','Japanese and Other Asian Languages'),
('74','영어','English'),
('75','독일어','German'),
('76','프랑스어','French'),
('77','스페인어·포르투갈어','Spanish and Portuguese'),
('78','이탈리아어','Italian'),
('79','기타 제어','Other Languages'),
('80','문학','Literature'),
('81','한국문학','Korean Literature'),
('82','중국문학','Chinese Literature'),
('83','일본문학 및 기타 아시아문학','Japanese and Other Asian Literature'),
('84','영미문학','English and American Literature'),
('85','독일문학','German Literature'),
('86','프랑스문학','French Literature'),
('87','스페인·포르투갈문학','Spanish and Portuguese Literature'),
('88','이탈리아문학','Italian Literature'),
('89','기타 제문학','Other Literatures'),
('90','역사','History'),
('91','아시아(동양)','Asia (East)'),
('92','유럽(구라파)','Europe'),
('93','아프리카','Africa'),
('94','북아메리카(북미)','North America'),
('95','남아메리카(남미)','South America'),
('96','오세아니아(대양주)','Oceania'),
('97','양극지방','Polar Regions'),
('98','지리','Geography'),
('99','전기','Biography');
