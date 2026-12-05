# Carte con effetto automatico

Queste carte fanno da sole il loro effetto: ti chiedono le scelte che servono (quali carte scartare, quale Pokémon cercare, su chi mettere i segnalini) e fanno il resto, con le loro condizioni e i loro limiti (una volta per turno, solo dall'attivo, solo quando entrano in panchina dalla mano…). Ogni carta ha il suo test in `test/effects.test.js` e `test/pokemon.test.js`.

Le altre si giocano come prima: gli effetti si fanno a mano con gli strumenti del tavolo.

Attenzione: carte diverse possono avere lo stesso nome (due Kadabra, tre Metagross…). Il motore riconosce l'Abilità o l'attacco per nome, quindi è automatica solo la versione elencata qui.

## Allenatori (28)

- Adventure Lantern
- Boss's Orders
- Buddy-Buddy Poffin
- Bug Catching Set
- Crispin
- Crushing Hammer
- Cyrano
- Dawn
- Dusk Ball
- Energy Retrieval
- Energy Switch
- Fighting Gong
- Hilda
- Judge
- Jumbo Ice Cream
- Lillie's Determination
- Max Rod
- Night Stretcher
- Poké Pad
- Pokégear 3.0
- Pokémon Catcher
- Prime Catcher
- Special Red Card
- Switch
- Team Rocket's Petrel
- Ultra Ball
- Unfair Stamp
- Wondrous Patch

## Pokémon (34)

- **Abra**: attacco Teleportation Attack
- **Alakazam**: Abilità Psychic Draw, attacco Powerful Hand
- **Budew**: attacco Itchy Pollen
- **Crustle**: Abilità Sturdy (sempre attiva), attacco Stone Edge
- **Dragapult ex**: attacco Phantom Dive
- **Drakloak**: Abilità Recon Directive
- **Drilbur**: Abilità Dig Dig Dig
- **Dudunsparce**: Abilità Run Away Draw
- **Dunsparce**: attacco Trading Places
- **Dusclops**: Abilità Cursed Blast
- **Dusknoir**: Abilità Cursed Blast, attacco Shadow Bind
- **Duskull**: attacco Come and Get You
- **Dwebble**: attacco Flail
- **Fezandipiti ex**: Abilità Flip the Script, attacco Cruel Arrow
- **Fletchling**: attacco Send Back
- **Genesect ex**: Abilità Metallic Signal, attacco Protect Charge
- **Kadabra**: Abilità Psychic Draw
- **Latias ex**: Abilità Skyliner (sempre attiva), attacco Eon Blade
- **Lillie's Clefairy ex**: Abilità Fairy Zone (sempre attiva), attacco Full Moon Rondo
- **Mega Excadrill ex**: attacco Undermine, attacco Maximum Drilling
- **Mega Kangaskhan ex**: Abilità Run Errand, attacco Rapid-Fire Combo
- **Mega Lucario ex**: attacco Aura Jab, attacco Mega Brave
- **Mega Rayquaza ex**: Abilità Ruler's Roar, attacco Storm Emerald
- **Meowth ex**: Abilità Last-Ditch Catch, attacco Tuck Tail
- **Metagross**: attacco Meteor Mash, attacco Luster Blast
- **Munkidori**: Abilità Adrena-Brain, attacco Mind Bend
- **N's Zekrom**: attacco Shred, attacco Rampaging Thunder
- **N's Zoroark ex**: Abilità Trade, attacco Night Joker
- **Pecharunt ex**: Abilità Subjugating Chains, attacco Irritated Outburst
- **Riolu**: attacco Accelerating Stab
- **Shaymin**: attacco Pinpoint Dive
- **Slowking**: attacco Seek Inspiration
- **Talonflame ex**: Abilità Excited Dive, attacco Talon Hunt
- **Teal Mask Ogerpon ex**: Abilità Teal Dance, attacco Myriad Leaf Shower

## In arrivo

Gli Strumenti e gli Oggetti Pokémon che cambiano i danni (Premium Power Pro, Maximum Belt, Hero's Cape…), gli Stadi che tolgono le Abilità (Team Rocket's Watchtower, Legendary Pyroduct…), le Energie speciali, poi via via le altre carte del meta.
