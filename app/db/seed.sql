-- Starting catalogue from the salon's flyer. Prices, lengths and staff are samples: change them in the app under Owner.
-- Safe to run again: existing rows are never overwritten.
INSERT INTO settings (id, data) VALUES (1, '{}') ON CONFLICT DO NOTHING;

INSERT INTO categories (id, name, name_my, photo, sort) VALUES
('hair','Hair','ဆံပင်','/img/hair.jpg',1),
('nail','Nail & Foot','လက်သည်း ခြေသည်း','/img/nail.jpg',2),
('lash','Eyelash','မျက်တောင်','/img/lash.jpg',3),
('threading','Threading','အပ်ချည်ဖြင့် အမွှေးနုတ်','/img/threading.jpg',4),
('spa','Spa','စပါ','/img/spa.jpg',5),
('waxing','Waxing','ဝက်စ်','/img/waxing.jpg',6),
('tattoo','Tattoo','တက်တူး','/img/tattoo.jpg',7),
('makeup','Make Up','မိတ်ကပ်','/img/makeup.jpg',8)
ON CONFLICT DO NOTHING;

INSERT INTO services (id, category_id, name, name_my, minutes, price, price_from, mode, ask, ask_minutes, room_kind, female_only, discreet, has_wait, return_weeks, addon, sort) VALUES
('shampoo','hair','Shampoo','ခေါင်းလျှော်',30,10000,false,'instant','none',0,NULL,false,false,false,4,true,1),
('cut','hair','Cut','ဆံပင်ညှပ်',45,25000,false,'instant','none',0,NULL,false,false,false,6,false,2),
('color','hair','Hair colour','ဆံပင်ဆေးဆိုး',150,120000,true,'request','hair',30,NULL,false,false,true,6,false,3),
('straight','hair','Hair straight','ဆံပင်ဖြောင့်',180,180000,true,'request','hair',30,NULL,false,false,true,12,false,4),
('perm','hair','Hair perm','ဆံပင်ကောက်',180,160000,true,'request','hair',30,NULL,false,false,true,12,false,5),
('treat','hair','Hair treatment','ပေါင်းတင်',60,60000,false,'instant','none',0,NULL,false,false,false,4,true,6),
('gel','nail','Gel colour','ဂျယ်လ်ဆေး',60,30000,false,'instant','gel',20,NULL,false,false,false,3,false,1),
('extension','nail','Extensions','လက်သည်းဆက်',120,60000,false,'instant','gel',20,NULL,false,false,false,3,false,2),
('overlay','nail','Overlay','လက်သည်း အိုဗာလေး',90,45000,false,'instant','gel',20,NULL,false,false,false,3,false,3),
('footscrub','nail','Foot scrub','ခြေထောက် စကရပ်',45,25000,false,'instant','none',0,NULL,false,false,false,4,true,4),
('footspa','nail','Foot spa','ခြေထောက်စပါ',60,40000,false,'instant','none',0,NULL,false,false,false,4,true,5),
('lashlift','lash','Lash lift','မျက်တောင်ကော့',60,40000,false,'instant','lash',0,NULL,false,false,false,6,false,1),
('lashext','lash','Lash extension','မျက်တောင်ဆက်',120,60000,false,'instant','lash',45,NULL,false,false,false,3,false,2),
('lip','threading','Lip threading','နှုတ်ခမ်းမွှေးနုတ်',15,4000,false,'instant','none',0,NULL,false,false,false,3,true,1),
('brow','threading','Eyebrow threading','မျက်ခုံးမွှေးနုတ်',15,5000,false,'instant','none',0,NULL,false,false,false,3,true,2),
('face','threading','Face threading','မျက်နှာမွှေးနုတ်',30,12000,false,'instant','none',0,NULL,false,false,false,4,false,3),
('bodyspa','spa','Body spa','ခန္ဓာကိုယ်စပါ',90,70000,false,'private','therapist',0,'bed',false,true,false,4,false,1),
('earspa','spa','Ear spa','နားစပါ',45,30000,false,'instant','none',0,'bed',false,false,false,4,false,2),
('privatewax','waxing','Private area (ladies)','ကိုယ်ရေးကိုယ်တာနေရာ (အမျိုးသမီး)',45,45000,false,'private','none',0,'private',true,true,false,4,false,1),
('wax','waxing','All areas','နေရာအားလုံး',45,15000,true,'private','none',0,'private',false,true,false,4,false,2),
('browtattoo','tattoo','Eyebrow tattoo','မျက်ခုံးတက်တူး',120,250000,true,'consult','consult',0,NULL,false,false,false,6,false,1),
('lashtattoo','tattoo','Eyelash tattoo','မျက်တောင်တက်တူး',90,200000,true,'consult','consult',0,NULL,false,false,false,6,false,2),
('liptint','tattoo','Lip tint','နှုတ်ခမ်းဆေးသွင်း',120,250000,true,'consult','consult',0,NULL,false,false,false,6,false,3),
('makeup','makeup','Make up','မိတ်ကပ်',90,80000,true,'event','event',0,NULL,false,false,false,0,false,1)
ON CONFLICT DO NOTHING;

INSERT INTO rooms (id, name, kind) VALUES
('00000000-0000-4000-8000-0000000000a1','Private room','private'),
('00000000-0000-4000-8000-0000000000b1','Spa bed 1','bed'),
('00000000-0000-4000-8000-0000000000b2','Spa bed 2','bed')
ON CONFLICT DO NOTHING;

INSERT INTO staff (id, name, name_my, title, gender, sort) VALUES
('00000000-0000-4000-8000-000000000001','Ma Thandar','မသန္တာ','Hair and make up','female',1),
('00000000-0000-4000-8000-000000000002','Ko Zaw Min','ကိုဇော်မင်း','Colour, straight and perm','male',2),
('00000000-0000-4000-8000-000000000003','Ma Ei Ei','မအိအိ','Nail and foot','female',3),
('00000000-0000-4000-8000-000000000004','Ma Hnin Ei','မနှင်းအိ','Lash, brow, waxing and spa','female',4)
ON CONFLICT DO NOTHING;

INSERT INTO staff_services (staff_id, service_id)
SELECT s.staff_id::uuid, v.id FROM (VALUES
  ('00000000-0000-4000-8000-000000000001','hair'),('00000000-0000-4000-8000-000000000001','makeup'),
  ('00000000-0000-4000-8000-000000000002','hair'),
  ('00000000-0000-4000-8000-000000000003','nail'),
  ('00000000-0000-4000-8000-000000000004','lash'),('00000000-0000-4000-8000-000000000004','threading'),
  ('00000000-0000-4000-8000-000000000004','waxing'),('00000000-0000-4000-8000-000000000004','spa'),
  ('00000000-0000-4000-8000-000000000004','tattoo')) s(staff_id, cat)
JOIN services v ON v.category_id = s.cat
WHERE NOT EXISTS (SELECT 1 FROM staff_services);

INSERT INTO staff_hours (staff_id, weekday, start_min, end_min)
SELECT s.id, d, 570, 1140 FROM staff s, generate_series(0,6) d
WHERE NOT EXISTS (SELECT 1 FROM staff_hours)
  AND NOT (s.id = '00000000-0000-4000-8000-000000000001' AND d = 1)
  AND NOT (s.id = '00000000-0000-4000-8000-000000000002' AND d = 2)
  AND NOT (s.id = '00000000-0000-4000-8000-000000000003' AND d = 3)
  AND NOT (s.id = '00000000-0000-4000-8000-000000000004' AND d = 4);
