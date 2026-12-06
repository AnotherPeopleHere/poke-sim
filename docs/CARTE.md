# Carte con effetto automatico

Queste carte fanno da sole il loro effetto: ti chiedono le scelte che servono (quali carte scartare, quale Pokémon cercare, su chi mettere i segnalini) e fanno il resto, con le loro condizioni e i loro limiti (una volta per turno, solo dall'attivo, solo quando entrano in panchina dalla mano…). Ogni carta ha il suo test in `test/effects.test.js`, `test/pokemon.test.js`, `test/tools.test.js` e `test/meta.test.js`.

Le altre si giocano come prima: gli effetti si fanno a mano con gli strumenti del tavolo.

Attenzione: carte diverse possono avere lo stesso nome (due Kadabra, tre Metagross…). Il motore riconosce l'Abilità o l'attacco per nome, quindi è automatica solo la versione elencata qui.

## Allenatori (45)

- Adventure Lantern
- Black Belt's Training
- Boss's Orders
- Briar
- Brock's Scouting
- Buddy-Buddy Poffin
- Bug Catching Set
- Ciphermaniac's Codebreaking
- Crispin
- Crushing Hammer
- Cyrano
- Dawn
- Dusk Ball
- Energy Recycler
- Energy Retrieval
- Energy Switch
- Fighting Gong
- Glass Trumpet
- Gwynn
- Hilda
- Judge
- Jumbo Ice Cream
- Kieran
- Lana's Aid
- Lillie's Determination
- Max Rod
- N's PP Up
- Night Stretcher
- Poké Pad
- Pokégear 3.0
- Pokémon Catcher
- Precious Trolley
- Premium Power Pro
- Prime Catcher
- Rosa's Encouragement
- Sacred Ash
- Secret Box
- Special Red Card
- Switch
- Team Rocket's Petrel
- Team Rocket's Transceiver
- Ultra Ball
- Unfair Stamp
- Wally's Compassion
- Wondrous Patch

## Pokémon (66)

- **Abra**: attacco Teleportation Attack
- **Alakazam**: Abilità Psychic Draw, attacco Powerful Hand
- **Annihilape**: Abilità Durable Body (sempre attiva), attacco Impact Blow, attacco Ghostly Blow
- **Applin**: attacco Tumbling Attack
- **Bayleef**: attacco Push Down
- **Bloodmoon Ursaluna ex**: Abilità Seasoned Skill (sempre attiva), attacco Blood Moon
- **Budew**: attacco Itchy Pollen
- **Celebi**: attacco Traverse Time
- **Chien-Pao**: Abilità Snow Sink, attacco Icicle Loop
- **Chikorita**: attacco Growl
- **Crustle**: Abilità Sturdy (sempre attiva), attacco Stone Edge
- **Dipplin**: Abilità Festival Lead (sempre attiva), attacco Do the Wave
- **Dragapult ex**: attacco Phantom Dive
- **Drakloak**: Abilità Recon Directive
- **Drilbur**: Abilità Dig Dig Dig
- **Dudunsparce**: Abilità Run Away Draw
- **Dudunsparce ex**: attacco Tenacious Tail, attacco Destructive Drill
- **Dunsparce**: attacco Trading Places, attacco Dig
- **Dusclops**: Abilità Cursed Blast
- **Dusknoir**: Abilità Cursed Blast, attacco Shadow Bind
- **Duskull**: attacco Come and Get You
- **Dwebble**: attacco Flail
- **Ethan's Ho-Oh ex**: Abilità Golden Flame, attacco Shining Feathers
- **Fan Rotom**: Abilità Fan Call, attacco Assault Landing
- **Fezandipiti ex**: Abilità Flip the Script, attacco Cruel Arrow
- **Fletchling**: attacco Send Back
- **Genesect**: Abilità ACE Nullifier (sempre attiva)
- **Genesect ex**: Abilità Metallic Signal, attacco Protect Charge
- **Hariyama**: Abilità Heave-Ho Catcher, attacco Wild Press
- **Hydrapple ex**: Abilità Ripening Charge, attacco Syrup Storm
- **Iron Leaves ex**: Abilità Rapid Vernier, attacco Prism Edge
- **Iron Thorns ex**: Abilità Initialization (sempre attiva), attacco Volt Cyclone
- **Kadabra**: Abilità Psychic Draw
- **Koraidon ex**: attacco Orichalcum Fang, attacco Impact Blow
- **Kyurem**: Abilità Plasma Bane (sempre attiva), attacco Trifrost
- **Latias ex**: Abilità Skyliner (sempre attiva), attacco Eon Blade
- **Lillie's Clefairy ex**: Abilità Fairy Zone (sempre attiva), attacco Full Moon Rondo
- **Lunatone**: Abilità Lunar Cycle
- **Mega Excadrill ex**: attacco Undermine, attacco Maximum Drilling
- **Mega Froslass ex**: attacco Resentful Refrain, attacco Absolute Snow
- **Mega Kangaskhan ex**: Abilità Run Errand, attacco Rapid-Fire Combo
- **Mega Lucario ex**: attacco Aura Jab, attacco Mega Brave
- **Mega Rayquaza ex**: Abilità Ruler's Roar, attacco Storm Emerald
- **Mega Skarmory ex**: attacco Sonic Ripper
- **Meganium**: Abilità Wild Growth (sempre attiva)
- **Meowth ex**: Abilità Last-Ditch Catch, attacco Tuck Tail
- **Metagross**: attacco Meteor Mash, attacco Luster Blast, attacco Bounce Back, attacco Metallic Hammer
- **Metang**: Abilità Metal Maker
- **Mew ex**: Abilità Memory Helix (sempre attiva), attacco Teleportation Burst
- **Munkidori**: Abilità Adrena-Brain, attacco Mind Bend
- **N's Zekrom**: attacco Shred, attacco Rampaging Thunder
- **N's Zoroark ex**: Abilità Trade, attacco Night Joker
- **Passimian**: attacco Coordinated Throwing
- **Pecharunt ex**: Abilità Subjugating Chains, attacco Irritated Outburst
- **Psyduck**: Abilità Damp (sempre attiva)
- **Raging Bolt ex**: attacco Burst Roar, attacco Bellowing Thunder
- **Riolu**: attacco Accelerating Stab
- **Shaymin**: Abilità Flower Curtain (sempre attiva), attacco Pinpoint Dive
- **Slowking**: attacco Seek Inspiration
- **Slowpoke**: attacco Well-Hidden, attacco Dangle Tail
- **Solrock**: attacco Cosmic Beam
- **Talonflame ex**: Abilità Excited Dive, attacco Talon Hunt
- **Tatsugiri**: Abilità Attract Customers
- **Teal Mask Ogerpon ex**: Abilità Teal Dance, attacco Myriad Leaf Shower
- **Wellspring Mask Ogerpon ex**: attacco Sob, attacco Torrential Pump
- **Zeraora**: attacco Thunder Raid

## Oggetti Pokémon (13)

Sempre attivi finché sono assegnati: PS, danni, costi di ritirata e di attacco, premi.

- Air Balloon
- Binding Mochi
- Brave Bangle
- Custom Vest
- Cynthia's Power Weight
- Gravity Gemstone
- Hero's Cape
- Hop's Choice Band
- Lillie's Pearl
- Lucky Helmet
- Maximum Belt
- Punk Helmet
- Sparkling Crystal

## Stadi (24)

Quelli sempre attivi cambiano le regole finché sono in gioco:

- **Area Zero Underdepths**: 8 posti in panchina con un Pokémon Tera
- **Battle Cage**: niente segnalini sulla panchina da effetti avversari
- **Festival Grounds**: niente condizioni speciali sui Pokémon con Energie
- **Forest of Vitality**: i Pokémon Erba si evolvono subito
- **Full Metal Lab**: −30 danni ai Pokémon Metallo
- **Gravity Mountain**: −30 PS alle Fasi 2
- **Jamming Tower**: annulla gli Oggetti Pokémon
- **Legendary Pyroduct**: niente Abilità ai Pokémon Evoluzione
- **Legendary Summit**: premi
- **Legendary Trench**: cure doppie
- **Lively Stadium**: +30 PS ai Pokémon Base
- **N's Castle**: ritirata
- **Nighttime Mine**: costo degli attacchi Tera
- **Postwick**: +30 ai Pokémon di Hop
- **Risky Ruins**: 2 segnalini a chi entra in panchina
- **Team Rocket's Watchtower**: niente Abilità ai Pokémon Incolore

Quelli che si usano (una volta per turno per ciascun giocatore): tocca lo Stadio al centro del tavolo, è evidenziato quando lo puoi usare.

- **Academy at Night**: una carta della mano in cima al mazzo
- **Grand Tree**: Base → Fase 1 → Fase 2 dal mazzo
- **Levincia**: 2 Energie Lampo dagli scarti
- **Lumiose City**: un Pokémon Base in panchina, poi il turno finisce
- **Prism Tower**: scarta 2, pesca 1
- **Spikemuth Gym**: cerca un Pokémon di Marnie
- **Surfing Beach**: scambia i Pokémon Acqua
- **Team Rocket's Factory**: pesca 2 dopo un Aiuto del Team Rocket

## Energie speciali (15)

Le Energie che forniscono, e i loro effetti (protezioni, danni, effetti quando le assegni dalla mano):

- Bubbly Water Energy
- Enriching Energy
- Growing Grass Energy
- Ignition Energy
- Legacy Energy
- Magnetic Metal Energy
- Mist Energy
- Neo Upper Energy
- Prism Energy
- Rocky Fighting Energy
- Shadowy Darkness Energy
- Spiky Energy
- Team Rocket's Energy
- Telepathic Psychic Energy
- Voltaic Lightning Energy

## In arrivo

Via via le altre carte del meta, in ordine di utilizzo.
