// Release changelog displayed under General Settings → Changelog.
// Add new releases to the top of CHANGELOG and bump APP_VERSION.

export const APP_VERSION = '1.15';

export const CHANGELOG = [
  {
    version: '1.15',
    date: 'Dec 25, 2026',
    title: 'Google Cast & TV Broadcast Mode',
    items: [
      {
        tag: 'New',
        text: 'Google Cast & TV Broadcast Mode: hosts can cast Bracket, Swiss, King of the Hill, Life Mode, and Movie Night directly to a Google TV or second screen without changing the mobile experience. Every leader spin and lock-in waits for players to confirm on their phones, and the top-center match timer starts automatically once lock-ins finish.'
      },
      {
        tag: 'New',
        text: 'Animated Bracket TV: full Single-Elimination and Double-Elimination (Winners, Losers & Grand Finals) bracket trees with animated golden winner lines, Double-Elim loser drop-downs, Deck Pool leader rolls or BYOD lock-ins, a live tables view, and a Champion finale displaying the winner’s leaders.'
      },
      {
        tag: 'New',
        text: 'Swiss, King of the Hill, Life Mode & Movie Night TV: animated Swiss table-assignment shuffle that holds until the host starts the round; King of the Hill gliding crown draw, crackling lightning face-offs, and post-round crown transfer/defend animations; Life Mode per-player rolling draft (Long Draft) and instant all-player ready board (Quick Draft); plus Movie Night pre-round leader spins and lock-ins.'
      },
      {
        tag: 'Improved',
        text: 'Life Mode Even Deck Dealing: when the deck pool doesn’t divide evenly across all players, everyone now gets an equal number of lives and any leftover decks are randomly benched (in both Quick Draft and Long Draft), with a clear Lobby notice before starting.'
      }
    ]
  },
  {
    version: '1.14',
    date: 'Dec 15, 2026',
    title: 'TCGplayer Buy Deck, Quick Actions & Deck Builder Polish',
    items: [
      {
        tag: 'New',
        text: 'TCGplayer “Buy deck” Mass Entry: buy any deck directly on TCGplayer from Deck Builder (next to Copy list on desktop or in the 3-dots menu on mobile) and Deck View. The button shows both the full deck price and your remaining cost after subtracting owned inventory, and lets you export the Full deck, Only what you need, or a Custom selection with an interactive card picker.'
      },
      {
        tag: 'New',
        text: 'Deck Quick Actions: right-click any deck on desktop — or tap and hold on mobile — on the Decks screen to Copy decklist, Duplicate deck, Share deck, or Delete deck (with confirmation).'
      },
      {
        tag: 'Improved',
        text: 'Mobile Deck View & PNG Poster: reformatted Deck View for cleaner mobile viewing with the TCGplayer Buy deck button built into the deck card, and added a blue TCGplayer cost pill to saved deck PNGs.'
      },
      {
        tag: 'Improved',
        text: 'Right-click any card in the Deck Builder database on desktop to remove one copy from your deck, and moved Changelog into General Settings → Changelog.'
      }
    ]
  },
  {
    version: '1.13',
    date: 'Dec 14, 2026',
    title: 'Price Watch, Location Audit, Banlist & Block Legality, and Clean Card Art',
    items: [
      {
        tag: 'New',
        text: 'Price Watch: tap “Watch price” on any card to track daily TCGplayer Low changes, view today’s price delta on card details, get in-app notifications when watched prices rise or drop, and manage your watchlist from Account → Price Watch.'
      },
      {
        tag: 'New',
        text: 'Location Audit (Inventory → Audit location): pick any drawer, binder, or lane, scan the physical cards inside, compare against what your database expects to spot missing or extra cards (including where misplaced cards are listed), and optionally sync that location to your scanned counts.'
      },
      {
        tag: 'New',
        text: 'Block Status, Banlist & Deck Legality: cards now display their official Block number (including rotated Block 1 and Standard-legal exceptions), while Deck Builder, Deck View, and Shared Decks show Standard vs Extra legality along with Banned, Limited 1, and Banned Pair indicators.'
      },
      {
        tag: 'New',
        text: 'Smarter Local Card Scanner: fixing a misread card with “Wrong card?” teaches your device to recognize it better on future scans (view or clear saved samples in General Settings → Scanner).'
      },
      {
        tag: 'New',
        text: 'Reload Card Images & Cache: added a “Clear cache & reload” button under General Settings → Database so you can refresh cached thumbnails and database files on mobile or desktop without signing out.'
      },
      {
        tag: 'Improved',
        text: 'Removed the “SAMPLE” watermark from 3,700+ OP07+, EB02+, ST14+, PRB, and alt-art database thumbnails (and updated the card scanner index to match).'
      },
      {
        tag: 'Improved',
        text: 'Deck Builder now supports unlimited copies for cards with “any number in your deck” rule text and marks special-rule cards with a Special Rules badge.'
      },
      {
        tag: 'Fixed',
        text: 'Fixed long unbroken card names overflowing the desktop card popup, replaced the TCGplayer link with a blue TCGplayer button and logo, separated “Watch price” and “Wrong price or link?” to prevent misclicks, and updated [Main] effect pills to blue.'
      }
    ]
  },
  {
    version: '1.12',
    date: 'Dec 10, 2026',
    title: 'Shareable Deck View, Keyword Effect Pills & Newest-First Database',
    items: [
      {
        tag: 'New',
        text: 'Shareable Deck View & Poster Export: open Deck View from the 3-dots menu in any deck for a themed full-deck showcase featuring Cost Curve, Card Breakdown, Counter Power, live deck value, your builder badge, a scannable 24-hour QR code, and one-tap PNG save/share.'
      },
      {
        tag: 'New',
        text: 'Color-Coded OPTCG Keyword Pills: card descriptions now highlight official keyword flags (like [On Play], [Blocker], [Rush], [Activate: Main], [Trigger], and [DON!!]) as color-coded inline badges for easier reading.'
      },
      {
        tag: 'New',
        text: 'Hide Leaked Cards Setting: toggle “Hide leaked cards” in General Settings → Database for a spoiler-free database and deck builder.'
      },
      {
        tag: 'New',
        text: 'Deck Backup Notifications: if an unreleased leaked leader is ever removed, any affected deck is automatically backed up and sent to your Notifications with a one-tap Copy decklist button.'
      },
      {
        tag: 'Improved',
        text: 'Newest-first Card Database ordering (showing leaked cards and the latest sets at the top) plus clear LEAKED badges on leaked cards in the Deck Builder and Leader Picker.'
      }
    ]
  },
  {
    version: '1.11',
    date: 'Dec 9, 2026',
    title: 'General Settings, Custom Themes, Shop Proxies, Leaked Cards & Scanner Upgrades',
    items: [
      {
        tag: 'New',
        text: 'General Settings page (Account → General Settings): switch Database and Inventory price displays between Market and Current Low, change your screen name (once every 24 hours), update your password, and edit your profile photo.'
      },
      {
        tag: 'New',
        text: '6 OPTCG Color Themes & Matching Logos: switch between Red, Blue, Green, Purple, Yellow, and Black themes with custom matching logos and theme-tinted glows across the app.'
      },
      {
        tag: 'New',
        text: 'Leaked Cards: browse upcoming cards labeled LEAKED in the database, filter with “Leaked cards only”, and automatically transition to official cards once sets release.'
      },
      {
        tag: 'New',
        text: 'Shop Custom Proxies: browse and order curated custom-art proxies directly in the Proxy Shop with live stock counts.'
      },
      {
        tag: 'New',
        text: 'LGS Bounty Integration & Manual Claim Upgrades: beating a bountied leader in LGS Mode automatically locks and submits your claim to admins; manual claims now support selecting your leader and uploading a proof photo.'
      },
      {
        tag: 'New',
        text: 'Request a Feature, Bug Report Screenshots & Mobile Install Button: submit feature ideas from Account, attach up to 3 screenshots to bug reports, and install the app directly on supported mobile browsers.'
      },
      {
        tag: 'Improved',
        text: 'Upgraded Anti-Glare Foil Scanner for smoother SR/foil card scanning, eliminated phantom empty-background scans, and synced 57 missing promo cards into the database.'
      },
      {
        tag: 'Fixed',
        text: 'Automatically clear “Reported” card price banners once resolved, polished Bounty Board leader card framing, and added a 1-hour cooldown before re-submitting a denied bounty claim.'
      }
    ]
  },
  {
    version: '1.10',
    date: 'Dec 7, 2026',
    title: 'DON!! Cards, Scanner Support & Pricing Upgrades',
    items: [
      {
        tag: 'New',
        text: '216 English DON!! cards added to the database with full character and finish names (such as Gold and Foil editions), live daily TCGplayer pricing, and Inventory tracking.'
      },
      {
        tag: 'New',
        text: 'DON!! Filter: toggle “Include DON!! cards” in Filters to browse DON!! alongside regular cards, or tap “DON!! only” to view just DON!! cards.'
      },
      {
        tag: 'New',
        text: 'Card Scanner DON!! Support: scan physical DON!! cards in Lookup or Bulk Inventory mode with Gold/Foil variant switching.'
      },
      {
        tag: 'New',
        text: 'Full-page Proxy Shop with Paste List ordering: paste a decklist from OPTCGSim, War TCG Decks, or any deck site to build proxy sheets automatically.'
      },
      {
        tag: 'Improved',
        text: 'Cleaner card IDs without alt-art suffixes, one-tap “Wrong price or link?” reporting on card details, and faster automatic database & scanner updates.'
      }
    ]
  },
  {
    version: '1.9',
    date: 'Dec 7, 2026',
    title: 'Proxy Shop, Mobile Gestures & Inventory Polish',
    items: [
      {
        tag: 'New',
        text: 'Proxy Shop: tap the Shop button between your Bounty and Notifications to order custom or database-card proxies (9 cards per sheet, live material stock check, no payment upfront) and track order status.'
      },
      {
        tag: 'Improved',
        text: 'Cleaner Inventory layout (Bulk Scan inside Add Cards, combined Import/Export and Share & Friends) plus tap any card in Inventory to inspect the full database view.'
      },
      {
        tag: 'Improved',
        text: 'Swipe down to dismiss cards and sheets, phone Back button closes cards/scanners/decks cleanly, movable & resizable bulk scan box, and subtle leader-color deck backgrounds.'
      }
    ]
  },
  {
    version: '1.8',
    date: 'Dec 6, 2026',
    title: 'Card Lookup Scanner & Bulk Inventory Scanner',
    items: [
      {
        tag: 'New',
        text: 'Quick Card Lookup Scanner: tap the camera button next to the Cards search bar to scan any physical One Piece card for instant identification, live TCGplayer prices, alternate-printing switcher, and one-tap inspection.'
      },
      {
        tag: 'New',
        text: 'Bulk Inventory Scanner: continuously scan a stack of cards directly into any inventory location with live quantity steppers, Normal/Foil & condition defaults, printing swapper, and batch review before saving.'
      },
      {
        tag: 'New',
        text: '100% on-device visual matching across all 5,100+ cards with flashlight toggle and photo-upload fallback for desktop or saved images.'
      }
    ]
  },
  {
    version: '1.7',
    date: 'Dec 6, 2026',
    title: 'Friends List, Personal QR Codes & Direct Invites',
    items: [
      {
        tag: 'New',
        text: 'Personal Friend QR Code & 6-character Friend Code attached to every account under Account → Friends.'
      },
      {
        tag: 'New',
        text: 'Scan a friend’s QR code or enter their code to add them, view their live bounty & Wanted poster, and compare bounties on the new Friends leaderboard.'
      },
      {
        tag: 'New',
        text: 'Send game invites, shared inventories, shared decks, and binder requests straight to friends’ Notifications without needing to scan or type codes.'
      }
    ]
  },
  {
    version: '1.6',
    date: 'Dec 6, 2026',
    title: 'Profile Photo Crop & Zoom, Bug Reports & Smooth Scrolling',
    items: [
      {
        tag: 'New',
        text: 'Interactive profile photo editor: drag to reposition and pinch or slide to zoom when uploading a new account image, with a live circular preview.'
      },
      {
        tag: 'New',
        text: 'Report a bug directly from your Account menu and track status updates or developer notes on your submitted reports.'
      },
      {
        tag: 'New',
        text: 'Swipe left and right on mobile to move smoothly between Cards, Inventory, Play, Decks, and Bounties.'
      },
      {
        tag: 'Fixed',
        text: 'Fixed infinite scrolling occasionally stalling on a loading spinner during broad or empty-search browsing.'
      }
    ]
  },
  {
    version: '1.5',
    date: 'Dec 3, 2026',
    title: 'Live Events, Announcements & Bounty Seasons',
    items: [
      {
        tag: 'New',
        text: 'Live Events: admins can launch Double Bounty First-Match events, Leader Spotlight bonuses (for using or beating featured leaders), and New Era seasonal resets with live countdown banners on Play and Bounties.'
      },
      {
        tag: 'New',
        text: 'In-app Notifications: receive admin announcements, upcoming event alerts, and feature updates in the Notifications bell alongside card requests.'
      }
    ]
  },
  {
    version: '1.4',
    date: 'Dec 3, 2026',
    title: 'Account Settings, LGS Match & Movie Night Sync',
    items: [
      {
        tag: 'New',
        text: 'LGS Match mode: 1v1, 1 table, 1 round, Best of 1 (Fun or Bounty) with confirmed results automatically saved to Local Results.'
      },
      {
        tag: 'New',
        text: 'Bounty anti-farming protection: repeat bounty matches against the same opponent within 24 hours scale down (100% → 50% → 25% → 0% cap).'
      },
      {
        tag: 'New',
        text: 'Account-saved Movie Wheel: edit your wheel under Host → Movie Night or in the lobby; synced to your account and brought along when joining.'
      },
      {
        tag: 'Improved',
        text: 'Movie Night wheel now spins and locks in live across every connected phone and device.'
      },
      {
        tag: 'New',
        text: '24-hour Deck Sharing: share any deck via QR code, 6-character code, or link to inspect and copy to your decks.'
      },
      {
        tag: 'New',
        text: 'Account Settings: upload or remove your profile photo (updates your avatar and Wanted poster), view this Changelog, Friends (WIP), and delete account.'
      },
      {
        tag: 'Fixed',
        text: 'Centered the desktop WANTED poster header so the trailing letter no longer clips.'
      }
    ]
  },
  {
    version: '1.3',
    date: 'Dec 3, 2026',
    title: 'Dynamic Card Pricing, Local Results & Desktop Layout',
    items: [
      {
        tag: 'New',
        text: 'Daily TCGplayer pricing via TCGCSV: Market & Current Low prices across Cards, Card Inspector, Deck Builder, and live Inventory value based on Current Low.'
      },
      {
        tag: 'New',
        text: 'Local Results & Leader Stats: log matches against any leader to track win rates, streaks, turn-order splits, and matchup ratios.'
      },
      {
        tag: 'Improved',
        text: 'Full desktop responsive layout across every tab with top navigation and side-by-side Deck Builder.'
      },
      {
        tag: 'Improved',
        text: 'Cleaner filter drawer and card browser header.'
      }
    ]
  },
  {
    version: '1.2',
    date: 'Dec 3, 2026',
    title: 'Bounties, QR Scanner & Leader Alt Arts',
    items: [
      {
        tag: 'New',
        text: 'Bounties tab with Wanted poster, Top 10 leaderboard, bounty-stakes games, and admin Bounty Board challenges.'
      },
      {
        tag: 'New',
        text: 'Alternate-art leader selector for decks and built-in QR code scanner for joining games and viewing shared inventories.'
      },
      {
        tag: 'Improved',
        text: 'Unified search and filter controls across Cards, Inventory, and Deck Builder.'
      }
    ]
  },
  {
    version: '1.1',
    date: 'Dec 3, 2026',
    title: 'Live Play Modes & Inventory Locations',
    items: [
      {
        tag: 'New',
        text: 'Live Play tab supporting Single/Double Elimination Brackets, Swiss, King of the Hill, Life Mode, Movie Night, and Open 1v1.'
      },
      {
        tag: 'Improved',
        text: 'Faster inventory location picker and storage section organization.'
      }
    ]
  },
  {
    version: '1.0',
    date: 'Dec 2, 2026',
    title: 'War TCG Launch',
    items: [
      {
        tag: 'New',
        text: 'Installable PWA with the full One Piece TCG card database, player accounts, Inventory tracker with Collectr CSV import/export, temporary Inventory Sharing, and legality-checked Deck Builder.'
      }
    ]
  }
];
