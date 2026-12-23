-- En kategori per bild i assets/kategorier. Bilderna publiceras som /kategorier/{slug}.webp.

insert into public.categories (slug, name, description, keywords, requires_license, sort, image)
select slug, name, description, keywords::text[], requires_license, sort, '/kategorier/' || slug || '.webp'
from (values
  ('stad-hemvard', 'Städ & Hemvård', 'Städning, tvätt och annat som får hemmet i ordning.', '{städa,städning,städ,flyttstäd,storstäd,tvätt,stryka,dammsuga,hemstäd}', false, 10),
  ('tradgard-utemiljo', 'Trädgård & Utemiljö', 'Gräs, häckar, snö och allt annat utanför dörren.', '{trädgård,gräs,klippa,gräsklippning,häck,ogräs,snö,snöskottning,löv,plantera,träd}', false, 20),
  ('djur-husdjur', 'Djur & Husdjurspassning', 'Rastning, passning och tillsyn av djur.', '{hund,katt,rasta,hundvakt,kattvakt,hundpromenad,djur,husdjur,kanin,häst}', false, 30),
  ('flytt-transport', 'Flytt & Transport', 'Flytthjälp, bärhjälp och körningar.', '{flytt,flytta,bära,bärhjälp,transport,släp,soffa,hämta,köra,skjuts,återvinning}', false, 40),
  ('montering', 'Montering & Ihopsättning', 'Möbler, hyllor och annat som ska skruvas ihop.', '{montera,montering,möbel,möbler,ikea,garderob,säng,hylla,skruva}', false, 50),
  ('smafix', 'Småfix & Hantverk', 'Små jobb i hemmet som kräver rätt verktyg.', '{fixa,laga,reparera,borra,tavla,gardin,småjobb,hantverk,knivslipning}', false, 60),
  ('maleri-tapetsering', 'Måleri & Tapetsering', 'Måla om, tapetsera och spackla.', '{måla,målning,tapet,tapetsera,spackla,fasad,staket,lackera}', false, 70),
  ('snickeri-bygg', 'Snickeri & Bygg', 'Altaner, golv, lister och andra byggen.', '{snickra,snickeri,bygga,altan,golv,lister,trall,dörr,carport,trä}', false, 80),
  ('it-teknik', 'IT-support & Teknikhjälp', 'Hjälp med dator, mobil, tv och nätverk.', '{dator,mobil,telefon,wifi,router,skrivare,tv,teknik,installera,surfplatta}', false, 90),
  ('laxhjalp-lektioner', 'Läxhjälp & Lektioner', 'Läxor, språk, musik och annat du vill lära dig.', '{läxhjälp,läxa,matte,engelska,svenska,lektion,undervisning,gitarr,piano,språk}', false, 100),
  ('fordon-maskin', 'Fordon & Maskin', 'Däckbyte, tvätt och enklare service.', '{bil,däck,däckbyte,cykel,moped,biltvätt,motor,gräsklippare,båt,service}', false, 110),
  ('fonsterputs', 'Fönsterputs', 'Rena fönster, inglasningar och uterum.', '{fönster,fönsterputs,putsa,ruta,inglasning,uterum}', false, 120),
  ('fest-event', 'Fest & Event', 'Hjälp inför, under och efter festen.', '{fest,kalas,bröllop,servering,dj,fotograf,dukning,barnkalas,student,bartender}', false, 130),
  ('sociala-medier', 'Sociala medier', 'Bilder, texter och hjälp med konton.', '{instagram,facebook,tiktok,inlägg,film,redigera,konto,hemsida}', false, 140),
  ('las-sakerhet', 'Lås & Säkerhet', 'Lås, larm och brandvarnare i hemmet.', '{lås,låsa,cylinder,larm,brandvarnare,kamera,dörrlås,säkerhet}', false, 150),
  ('skadedjur', 'Skadedjur', 'Förebygga och bli av med objudna gäster.', '{myror,möss,råttor,getingar,getingbo,silverfisk,skadedjur}', false, 160),
  ('ror-vvs', 'Rörmokeri & VVS', 'Avlopp, kranar och enklare byten.', '{avlopp,kran,vattenlås,rör,rörmokare,toalett,stopp,läcka,diskmaskin,vvs}', true, 170),
  ('el-installation', 'El & Installation', 'Lampor och enklare eljobb. Fasta installationer kräver elinstallationsföretag.', '{el,lampa,elektriker,uttag,strömbrytare,belysning,kabel}', true, 180),
  ('ovrigt', 'Övrigt', 'Allt som inte passar någon annanstans.', '{hjälp,övrigt,annat,diverse,ärende,kö,handla}', false, 999)
) as v(slug, name, description, keywords, requires_license, sort);

insert into public.categories (parent_id, slug, name, sort)
select p.id, private.slugify(s.name), s.name, s.o * 10
from (values
  ('stad-hemvard', '{Hemstädning,Flyttstädning,Storstädning,Tvätt och strykning}'::text[]),
  ('tradgard-utemiljo', '{Gräsklippning,Häckklippning,Ogräsrensning,Snöskottning,Plantering}'),
  ('djur-husdjur', '{Hundpromenad,Hundpassning,Kattpassning,Andra djur}'),
  ('flytt-transport', '{Flytthjälp,Bärhjälp,Hämta och lämna,Köra till återvinningen}'),
  ('montering', '{Möbelmontering,Hyllor och förvaring,Vitvaror på plats}'),
  ('smafix', '{Hänga upp saker,Laga och reparera,Slipning av knivar och verktyg}'),
  ('maleri-tapetsering', '{Måla inomhus,Måla utomhus,Tapetsera}'),
  ('snickeri-bygg', '{Altan och trall,Golv och lister,Dörrar och fönster,Staket}'),
  ('it-teknik', '{Dator och skrivare,Mobil och surfplatta,Wifi och nätverk,Tv och ljud}'),
  ('laxhjalp-lektioner', '{Matematik,Språk,Musiklektioner,Andra ämnen}'),
  ('fordon-maskin', '{Däckbyte,Biltvätt,Cykelreparation,Trädgårdsmaskiner}'),
  ('fonsterputs', '{Putsa fönster,Inglasad balkong och uterum}'),
  ('fest-event', '{Servering och disk,Foto och film,Musik och dj,Barnkalas}'),
  ('sociala-medier', '{Kom igång med konton,Bild och film till inlägg,Enkel hemsida}'),
  ('las-sakerhet', '{Byta lås,Larm och kameror,Brandvarnare}'),
  ('skadedjur', '{Myror och insekter,Möss och råttor,Getingbo}'),
  ('ror-vvs', '{Stopp i avlopp,Kranar och vattenlås,Koppla in maskiner}'),
  ('el-installation', '{Lampor och belysning,Uttag och strömbrytare}'),
  ('ovrigt', '{Handla och ärenden,Köa och hämta,Något helt annat}')
) as v(parent, names)
join public.categories p on p.slug = v.parent
cross join unnest(v.names) with ordinality as s(name, o);
