# Changelog

All notable changes to the Tarkov Weapon Mod Optimizer.

## [v3.9.0] — 2026-12-31

### Added
- **Parts you have**: Mark the parts in your stash, and how many of each, in the parts gallery or the part search. These parts are free, do not count towards the Budget Limit, and work even if you can't buy them. The optimizer uses one only if it improves the build. To force a part onto the weapon, lock it. You can mark parts in Optimize, Explore and Gunsmith. The marks survive a reload. The site clears them, along with your required and banned parts, when you change the weapon or the game mode.
- **"I already have" when no build fits**: If you can't buy a part that the build needs, the result lists it under "I already have". Click it to mark the part and search again.
- **Fully loaded weight and overswing**: Pick a round under Ammo. The results then show weight and overswing for the unloaded weapon and for the fully loaded one, for example with 30+1 rounds. Rounds add weight only. They cost nothing and are not in the parts list.
- **"Count rounds in the weight"**: Turn this on to make TrueErgo and Prevent Overswing use the fully loaded weight in Optimize and Explore. The optimizer then compares magazines with their rounds in them. The option is off by default.
- **Ammo follows the weapon**: The list shows only rounds that the weapon can fire. When you change weapons, the site uses your last pick for that caliber. If that round does not fit, it keeps the current round. If neither fits, it takes the heaviest round that does. A note tells you when the round has changed.

### Changed
- **Light themes**: Weapons and parts stand on light cards, without the dark box behind them. Dark parts are brighter, so you can see rails and edges. The results area and the cards are lighter, and the borders have more contrast. The dark themes have not changed.
- **"Can't buy now" label**: The parts gallery and the part search mark every part that no trader, barter or Flea Market offer gives you with your current settings.

### Fixed
- **Cancel button**: If you started a search while the site was still checking the last result, Cancel did nothing and the search ran anyway. Cancel now stops the search in Optimize, Explore and Gunsmith.
- **MSGL in Explore**: With a Min Magazine Capacity of 1 to 6, Explore said that the MSGL had no build. The game data gives its cylinder a capacity of 0. The site now counts 6 rounds.

## [v3.8.0] — 2026-12-29

### Added
- **Full-screen workbench**: On a wide window, the settings sit in their own column beside the results, and each scrolls on its own. The results use the full width of the screen. From 1920px, Explore shows the points list or an open build beside the chart, and the Detailed build list has two columns.
- **Two light themes**: Nord Snow and Flexoki Paper, both low glare. Weapon and part pictures keep a dark background there, so they stay easy to see.
- **Settings survive a reload**: The site now remembers your weapon, weights, limits, part filters, Explore settings and Gunsmith task.
- **"Settings changed" notice**: When you change a setting after a search, the old result says so instead of still looking current.
- **Which solver ran**: Every result starts with one status card that shows the outcome, the time and the solver, DP or MILP. The score, bounds and gap are under Details.
- **Fire mode filter**: The weapon gallery can filter by full auto, burst or single fire, next to caliber and class. Weapons are grouped by caliber and fire mode, and Explore can select a whole group at once.
- **More in Explore**: Limits that come from Optimize are listed and can be removed there. TrueErgo has a switch in Explore too. A build you open from the chart shows its stats, and "Open in Optimize" takes it over. The points of the chart also work with the keyboard.
- **All traders at once**: One row sets the loyalty level of every trader.

### Changed
- **Build results**: A large picture of the weapon now stands beside its stats, with the trader, price and preset parts below. Trader portraits show the name and loyalty level inside the picture. Barter offers have a swap icon instead of the letter B.
- **Tree view**: The tree now starts at the weapon, and every part is indented under the part it is mounted on. Hover a row to see its path from the weapon. Detailed, Tree and Table are now one switch, and the Compact view is gone.
- **Parts gallery**: Parts look like the tiles in the build results and are sorted into the game's own category tree. You can collapse any category, and each one shows its part count and how many parts you required or banned.
- **Forgiving search**: Searches ignore spaces, punctuation, accents and word order, so "ak74" and "hk416" now find their weapons.
- **Weight presets**: The buttons form an even grid, and the one in use is highlighted. The price weight is now at least 1, so the "Recoil" and "Ergo" buttons may pick a slightly weaker build that is much cheaper. "Recoil+" and "Ergo+" now give price 2% instead of 10%, which favours stats over price.
- **Gunsmith always picks the cheapest build**: The "Better stats" choice is gone, because a task gives nothing extra for a better gun. The task is now one card with part icons. If you can't buy the parts yet, it lists single changes to your market, barter or level settings that would give you a build.
- **New look**: The header has a new scope logo and underlined tabs. All icons are drawn in one style, colour is kept for things that need your attention, and help texts have titles and separate formulas.
- **Methodology guide**: Rewritten to cover both exact solvers, with four diagrams and links to Wikipedia.
- **Phones**: The Run button stays at the bottom of the screen, and small buttons are easier to hit.
- **Under the hood**: The live site now changes only when a version is released. Changes that cannot affect the solver get a shorter automatic test run, and every release still runs the full one.

### Fixed
- **"Exclude dogtags" in other languages**: The option missed the dogtag barters in 12 of the 16 languages, including Chinese, so builds could still ask for dogtags. It now works in all of them. Some of these builds get more expensive, because they no longer rely on dogtags.
- **Part rules from another weapon**: With weapons picked in Explore, a part you had required or banned for them also applied to a different weapon in Optimize, where it could rule out every build. Each tab now uses only the rules its own weapons can take.
- **Part rules lost with the language**: Changing the language no longer clears your required and banned parts.
- **Explore crash after an update**: Opening Explore in a tab left open during a site update could replace the page with an error. The page now reloads once and opens Explore. Tabs opened before this version may still need one manual reload.
- **Gunsmith result under the wrong task**: Switching tasks could show the old build under the new task's weapon. The old build is now cleared.
- **Explore chart**: Points no longer slide off the axis when the chart changes size, and the ergonomics axis ends at 100.

## [v3.7.0] — 2026-12-28

### Added
- **Help when no build fits**: When your limits rule out every build, Optimize now lists single changes that would give you one, such as "Raise Max MOA to 1.21" or "Allow Flea Market". One click makes the change and optimizes again. Your previous build stays on screen, dimmed, instead of disappearing.
- **Seller and loyalty level**: Part rows, the base gun and the copied build text now say who sells each item and at which level, such as "Mechanic LL3".
- **Time limit**: The Advanced menu now lets you choose how long a search may run: 15, 30, 60, 120 or 300 seconds. The default is still 60. In Explore, each weapon gets the full time. Gunsmith uses the setting too.

### Changed
- **Much faster Explore with TrueErgo**: A new exact method works out the whole curve from all combinations of parts, instead of searching again for every point. On the AK-74N, HK 416A5 and SVDS, a curve against recoil took about 9 to 23 seconds and now takes less than one. On the M4A1 it takes about 6 seconds instead of 20. Most other Precise requests use the new method too. Sweet Spot, price limits, MOA limits and curves of recoil against price still use HiGHS. When several builds score the same, you may get a different one than before.
- **Explore with TrueErgo plots TED**: With TrueErgo on, the curves that showed ergonomics now show TED, which also counts the weapon's weight. The old curves missed better builds: on the AK-74N, some had up to 11% less recoil, or cost up to 27% less, at the same TED.
- **Cheapest Gunsmith builds**: A Gunsmith task only needs its requirements met, so the default is now the cheapest build that meets them. Over the 29 PvP tasks that have a build, the total cost fell by 16%, and no task got more expensive. These builds have weaker stats. Switch to "Better stats" for the old behaviour. The site remembers your choice.
- **Start with weapon selection**: Optimize and Explore now open on the weapon gallery instead of a gun you did not pick. Changing the language or game mode keeps your weapon.
- **Game icons**: Part thumbnails now show the dark icon tile from the game, so parts are easier to recognise. Hovering still shows the large picture.
- **Faster HiGHS searches**: Sweet Spot, and TrueErgo on the largest guns, usually finish sooner. A few requests take up to about a second longer.

### Fixed
- **Out-of-date Gunsmith tasks**: 18 of the 29 saved tasks no longer matched the tarkov.dev data, and one task was missing. Tasks now load live for your game mode. If that fails, you see a saved list with a notice. Requirements the optimizer has no data for are listed for you to check in the game.
- **Ends of Explore curves**: The first and last build of a curve could be worse than necessary on one of the two stats shown. The M4A1 at 100 ergonomics came back with 69.5 vertical recoil, although 60.1 was possible. In Precise mode, which Auto always uses for Explore, each end is now the best on its own stat and then on the other one. When price is the ignored stat, these builds can cost much more than before, so set a price limit if that matters.
- **Result under the wrong weapon**: If you switched weapons during a search, its answer could appear under the new weapon. It is now dropped.

## [v3.6.8] — 2026-12-27

### Changed
- **Newer solver**: The engine that searches for the best build is updated from HiGHS 1.15.1 to 1.16.1. It gives the right answer on all the saved cases where the old one needed a workaround, and our own checks stay in place. Speed is about the same, and in our tests every single build scored the same as before. A few Sweet Spot recommendations change, mostly because several builds share the lowest price. The first visit downloads about 0.2 MB more.

### Fixed
- **Solver files after an update**: Browsers may keep an old copy of the solver files, for up to a year with the Docker image. After a solver update like this one, the site would have refused that copy and found no builds. Each solver version now has its own address, so you always get the matching files.

## [v3.6.7] — 2026-12-27

### Fixed
- **Cheaper Sweet Spot builds when stats tie**: Sweet Spot first looks for the best ergonomics and the best recoil a gun can reach, and often many builds reach them equally well. It used to take any of those, so the recommendation depended on the order of the parts in the data: the same M16A1 request could come out at about 270,000 or 138,000 roubles. It now takes the cheapest of them. On the 23 largest guns, more than half of the recommendations we tested got cheaper, and the average over all of them is about 13,000 roubles less. A few cost more, by up to about 12,000 roubles. Sweet Spot with TrueErgo or Prevent Overswing also finishes sooner on these guns, with Prevent Overswing in about a quarter to a third less time.
- **Best build missed when one weight is far larger than the rest**: On rare requests, such as the "Recoil" button with Prevent Overswing on the AK-74M or AK-103, Precise mode could label a build as the best although another one with the same recoil was up to about 3,800 roubles cheaper. You now get the cheaper one.

## [v3.6.6] — 2026-12-27

### Changed
- **Faster TrueErgo and Prevent Overswing**: Builds with either option now usually come about 1.5 to 2 times as fast, with the same score. The "Ergo" button with TrueErgo gains the most: some guns took up to a minute, and now none of the 175 guns we tested needs more than about 3 seconds. Explore curves with TrueErgo take about half the time on the largest guns, and all 66 curves we tested now finish without missing points. A few builds take up to 0.7 seconds longer. Sweet Spot with TrueErgo is about twice as fast too, but on some guns it now recommends a different build.

### Fixed
- **Cheapest build with "Ergo" and TrueErgo**: On a few of the largest guns (the AK and M4 families), this combination could return a build up to about 9,000 roubles dearer than another one just as good. You now get the cheaper one.

## [v3.6.5] — 2026-12-27

### Fixed
- **Much cheaper builds when stats tie**: With the price weight at 0, such as the "Recoil" and "Ergo" buttons, many builds have equally good stats, and the optimizer could return any of them. It now picks the cheaper one. An MP5 with only recoil weighted went from about 1.44 million to 105,000 roubles at the same recoil. With either button, more than half of the guns get a cheaper build. The stat you asked for is never worse, but the other one can change. With TrueErgo on, some of these requests take longer, usually a second or two and up to about 10 seconds. Sweet Spot is unchanged.

### Changed
- **Fuller Explore curves with TrueErgo**: On the largest guns (the AK and M4 families), Explore with TrueErgo or Prevent Overswing now uses Precise mode when precision is set to Auto. Far fewer curves stop at the 60 second limit with points missing, and most finish sooner. An AKMN curve that used to stop with 2 points now shows 10 in about 40 seconds. A few curves take longer, and devices with one or two processor cores see little difference.

## [v3.6.4] — 2026-12-27

### Fixed
- **Missing points in Explore**: Some Explore curves had gaps, and some ran until the 60 second limit, because a build that landed exactly on one of the curve's steps was rejected by mistake. Those points now appear. This was most common for recoil against price, on more than a quarter of the guns: curves that used to reach the limit there now finish in under half a minute, and most in a few seconds. Explore with TrueErgo gets the same fix, but can still be slow on guns with many parts.

## [v3.6.3] — 2026-12-27

### Fixed
- **Sweet Spot on some guns**: In Precise mode (also used automatically for most requests), Sweet Spot could run until the time limit and find no build on a few guns, such as the FN SCAR-H and SCAR-L. It now finishes in a few seconds.
- **Best builds labelled as unproven**: On the same guns, a build with the recoil weight close to 100 could be labelled "not proven optimal" although it was the best one, sometimes after a long wait. It is now labelled the best build, and the result comes faster.

### Changed
- **Clearer result texts**: Result labels, reasons and help texts now say what you got, without long disclaimers about what was not proved. Updated in all 16 languages.

## [v3.6.2] — 2026-12-27

### Changed
- **Faster Precise mode**: Precise mode (also used automatically for most requests) now tries a smaller model first. Requests that took more than a second usually run about twice as fast, and some about 4 times as fast. Precise Explore curves take about a third less time, and Sweet Spot gains less, because only its last step changed. A few requests take up to a second longer. The checks that prove a build is the best have not been loosened. A few builds change to a different one with the same score. Fast mode is unchanged.

## [v3.6.1] — 2026-12-26

### Changed
- **Faster TrueErgo in Fast mode**: TrueErgo and Prevent Overswing in Fast mode (also used automatically for the largest guns) now solve a smaller model. Requests that took more than a second usually run about twice as fast, and some more than 4 times as fast. A few that were already quick take up to half a second longer. Most builds are unchanged; some are a different build with an equal or almost equal score. Precise mode, Sweet Spot and Explore are unchanged.

## [v3.6.0] — 2026-11-30

### Added
- **Assembly tree**: Tick "Tree" above the build list to see parts in the order they attach: receiver, then barrel, then muzzle device, and so on. Branches fold open and closed, and parts that come with the preset are marked. Works in the Detailed, Compact and Table views. Thanks to @el1xz.
- **Short names on icons**: Part icons now show the short name the game prints on them (such as `CQB 556` or `GS-5B`), so you can find the same part in your stash faster.

## [v3.5.0] — 2026-11-30

### Changed
- **Faster Sweet Spot in Fast mode**: Sweet Spot in Fast mode (also used automatically for the largest guns) now solves a smaller model. Slow requests run about 2 to 3 times faster: one that used to stop at the 60 second limit now finishes in about 20 seconds. Most builds are unchanged; a few are a different build with an almost equal score. Precise mode is unchanged.

### Fixed
- **Fewer time-outs**: Some Fast Sweet Spot requests with certain trader levels, flea market or barter settings ran until the time limit. They now finish, and often find a better build.
- **Honest result labels**: If a request's prices are so extreme that Fast can't compare builds reliably, the result is no longer labelled the best build.
- **Translations**: 14 texts that still showed English in 14 languages are translated, and two help texts read more plainly.

## [v3.4.0] — 2026-11-17

### Changed
- **Result at a glance**: A solved build now opens with one card that shows the weapon, its name and the three numbers you trade off: ergonomics, vertical recoil and total cost. Horizontal recoil, weight, MOA and TED sit on one line below.
- **Readable build list**: Each part shows its full name first. Stat changes are a line of small text under the name instead of coloured badges, and only a change that hurts the build is red.
- **Phone layout**: The footer now scrolls with the page, and pressing Optimize brings the result into view.
- **Under the hood**: The site is built with newer tools and libraries, and every change is now tested automatically before it goes live.

## [v3.3.0] — 2026-11-17

### Added
- **Keyboard support**: Every control now works without a mouse. Tab reaches the footer links, help icons and gallery cards. Enter in the category filter requires a category, Enter on an item name copies it, and the arrow keys move the weight triangle (hold Shift to move 5 points at a time).
- **Switch a filter tag**: Click a required or banned category or part tag to flip it between required and banned.
- **Screen reader names**: Switches, sliders, dropdowns and the lock and ban buttons now say what they control. Help text and barter details open on keyboard focus, and Escape closes them.

### Changed
- **Faster first load**: The first visit downloads about a third less code and almost no blocking styles. The formula, chart and changelog code now loads only when you open those parts.
- **Easier to read**: Main buttons now use dark text on the blue accent, and secondary text is brighter on the One Dark and Tokyo Night themes. Scrollbars are easier to see on every dark theme.
- **Touch**: The weight triangle can be dragged on a phone without scrolling the page.
- **Safer page**: The site now ships a content security policy that only lets its own scripts run.
- **Newer browsers required**: The optimizer now needs Chrome 119, Firefox 121 or Safari 17.4, or newer.

### Fixed
- **No white flash**: The page no longer flashes white before the dark theme appears.
- **Endless loading**: If the game data server stops answering, loading now gives up after a minute and retries instead of spinning forever.
- **Phone layout**: The footer is no longer hidden under the browser's address bar.
- **Keyboard bugs**: Enter on a picked weapon's remove button now removes it instead of opening the gallery, and Enter on a panel's reset button no longer also collapses the panel.

## [v3.2.3] — 2026-10-27

### Changed
- **Faster TrueErgo in Fast mode**: Sweet Spot with TrueErgo in Fast mode (also used automatically for the largest guns) takes less than half the time across all guns, and 16 fewer requests stop at the time limit. TrueErgo and Prevent Overswing in Fast mode are about 30% faster. Fast now stops once its build is within a tiny margin of the best one (0.1 ergonomics points) instead of proving the last fraction. Most builds are unchanged; a few are a different build with an almost equal score. Precise, Explore and builds without TrueErgo are unchanged.

## [v3.2.2] — 2026-10-18

### Changed
- **Faster Sweet Spot with TrueErgo**: Sweet Spot with TrueErgo takes about a quarter less time across all guns, and much less on the slowest ones, such as the AK family, the AUG A3 and the Saiga-12K. The optimizer now skips weight ranges that can't beat the best build already found, without solving them. The builds you get and their scores are unchanged.

### Fixed
- **Sweet Spot timeouts**: Sweet Spot with TrueErgo on the AK-74M and AK-103 used to stop at the time limit and now finishes with a confirmed best build. The AK-74M, AK-101, AK-103 and AKS-74N in Fast mode now finish in about a second instead of timing out.

## [v3.2.1] — 2026-10-18

### Fixed
- **Translations**: About 2,600 texts that still showed in English in the other languages are now translated, including the methodology page, the gallery, Explore, result explanations and error messages. Czech, Hungarian, Polish, Romanian, Slovak and Turkish gain the most. A few terms that were worded two different ways within one language now match.

## [v3.2.0] — 2026-10-18

### Added
- **PvP Season server**: The game mode switch now has a third option, PvP Season, next to PvP and PvE. It uses the season server's prices, traders and flea market, so builds match what you can buy there.

## [v3.1.2] — 2026-10-18

### Changed
- **Faster solving**: Builds with ergonomics in play solve faster in both Precise and Fast mode. The builds you get and their scores are unchanged.

### Fixed
- **Precise mode**: Precise now confirms the best build in some cases where it used to give up on the guarantee, such as builds whose ergonomics sit right at the lower limit.

## [v3.1.1] — 2026-10-14

### Fixed
- **Guns you can't buy**: A gun that no trader sells, that has no barter or flea offer, and whose presets can't be bought either (with your current settings) used to come back as "impossible", for example the PKP for Gunsmith Part 25, the flare guns and the MSGL. The build now assumes you already own the gun: it costs nothing, and the result says "Uses your own PKP (it can't be bought)". If any version of the gun can be bought, nothing changes.

## [v3.1.0] — 2026-10-13

### Changed
- **Faster Precise search**: Precise now runs up to 3 solver copies side by side in the browser (one fewer than your CPU cores, at most 3). With TrueErgo the slowest guns finish about 40% sooner. Answers are the same as before, part for part.
- **Fewer repeat checks**: A TrueErgo search step that will be split anyway no longer waits for a second confirmation, about 20% less time on TrueErgo requests. Together with the parallel solves, a TrueErgo AKMS request drops from about 54 s to about 16 s.
- **Sweet Spot starts faster**: Its three starting solves (best ergonomics, best recoil, lowest price) now run at the same time; plain Sweet Spot spends about a third less time on them.

### Fixed
- A rare clash when two solves shared the single in-browser solver copy (Fast mode, or browsers that cannot start extra workers): if one crashed, the other could keep running on the discarded copy.

## [v3.0.0] — 2026-10-12

### Changed
- **New solver model**: Builds are now solved on a model of the real part tree, checked against an independent reference on every rule (slots, required slots, conflicts, presets, barters, stash, quantities, MOA, TrueErgo). Precise answers are proved optimal; the bigger guns (AK and M4 families) that used to time out now prove their best build in a few seconds.
- **Auto picks the mode for you**: Precise for every normal request. With TrueErgo or Prevent Overswing, the largest guns use Fast so the answer comes back in time; those results say "build found" and are marked approximate.
- **Plain results**: The result says "best build" only when it is proved. Anything else says what it is ("build found", "not proved"), and the technical detail (bounds, gap, model) sits in a collapsed Details section.
- **One copy per part in Fast**: Fast installs each part at most once unless you allow repeats.

### Added
- **Advanced menu**: Precision (Auto, Fast, Precise), allow repeated parts, and Sweet Spot.
- **Lowest MOA finder**: Turning on the MOA limit finds the lowest MOA the gun can reach and sets the slider range.
- **Cancel keeps the build**: Cancelling a search shows the best verified build found so far.

### Fixed
- A request could crash on some guns when the solver returned an internal error; it now retries and returns a result.
- Some searches could report a build as best when a better one existed, or call a weapon impossible when it was not. Every shown build is re-checked part by part, and "impossible" needs two independent confirmations.
- Prevent Overswing MOA searches stopped early with a wide range; they now finish.

### Removed
- The old LP builder and the npm `highs` package. The app uses one pinned HiGHS build.

## [v2.14.0] — 2026-09-29

### Added
- **Overswing strength**: When a build overswings, the TED card now also says how hard aiming in kicks the weapon, as a percentage. It is 0% at 3 kg of effective weight (weight x (1 - ergonomics / 100)) and 100% at 7 kg, so "Overswing strength 45%" separates a slight overswing from an unusable one. It uses the same gear modifier as TED, and is nonzero exactly when TED is negative.
- **TED per part**: Each part in the build shows how much TED it adds (green) or costs (red): the build's TED minus its TED without that part. It appears next to the ergonomics tag in every view and as a TED column in the table view, for Optimize, Explore and Gunsmith results. It is arithmetic on the finished build, not a re-solve, so it explains why a heavy high-ergonomics part was or was not worth taking. Deltas under 0.05 are hidden.

## [v2.13.0] — 2026-09-29

### Changed
- **EvoErgo is now TrueErgo, and it optimises the real number**: The old mode maximised an approximation of weight-adjusted ergonomics. It now maximises TrueErgoDelta (TED) itself: effective ergonomics (clamped to 0-100, after the armour/gear modifier) minus the weight penalty `max(0, 100 - 300/W)`, which is zero at or under 3 kg. The stat card shows TED, and reads "No overswing" at TED >= 0. The setting carries over from the old EvoErgo toggle.
- **Tchebycheff balances the real objectives**: The ideal and nadir points are computed in the same axes the final solve uses (raw ergonomics or TED, recoil, purchase cost), and each endpoint keeps every constraint you set. If an endpoint cannot be certified the request reports that instead of substituting a default ideal point.
- **One time limit per request**: The limit now covers the ideal-point endpoints and the search together, and `solve_time_ms` reports the whole call rather than the last sub-solve.

### Fixed
- **Prevent Overswing could call a feasible weapon infeasible**: The weight limit was enforced with tangent lines to a concave curve, which sit on the wrong side of it and cut off valid builds. Picking one part could remove another that fit. Weight is now handled by splitting it into intervals, each with a secant bound that is valid only inside its interval. A build is accepted only after its exact TED is recomputed from the reconstructed parts.
- **TrueErgo search could return a worse build as optimal**: Fractional or rounded placements are rejected, and a build that breaks a hard limit after reconstruction is discarded rather than reported.
- **Honest status when the search stops early**: Results report `optimal` only when the gap between the best build and the proven bound is within tolerance. If a node or time limit stops the search first, a verified build is shown as `feasible` (not proven optimal), and with no verified build the result is `incomplete` rather than `infeasible`. The result banner shows the lower and upper bound, the gap and the tolerance.
- **Precise placement for nonlinear modes**: TrueErgo and Prevent Overswing always use exact slot placement, since bounds computed on the faster model would not describe a build you can actually assemble.

### Removed
- The quadratic EED display and the linear "ergo minus 15 kg" claims in the methodology guide.

## [v2.12.0] — 2026-09-20

### Added
- **Parts gallery**: The mod filter's search box only showed results once you typed, capped at ten, so requiring or banning a part meant already knowing its name. "Browse parts" opens every part the weapon can reach as an icon grid grouped by handbook category, with a name search and a category scope. Clicking a card requires the part; the corner toggle bans it. It sits alongside the search box rather than replacing it, and both edit the same lists.
- **Incompatible parts are greyed out**: Once a part is required, anything that provably cannot share a build with it is ruled out — parts that conflict with it, and parts whose every possible slot is already claimed by a required part with no choice of slot. This is a necessary condition, not a sufficient one: budget, trader levels and other constraints can still make a selectable part infeasible, and the solver remains the authority. The search box applies the same rule, so it can no longer add a part the gallery has ruled out. Not offered when Explore is comparing several weapons, since one weapon's slot layout says nothing about another's.
- **Magnification on sights**: Sight cards show their power ("1x", "1-6x", "2.5-8x"), and the gallery can filter by it. A power matches any sight whose range reaches it, so a 2-7x appears under 2x, 4x and 7x; "1x" is the exception and means non-magnifying sights only. Only powers the current weapon's sights actually have are offered.

### Changed
- **Required and banned are one state per part**: Requiring a banned part now un-bans it, and the reverse, everywhere the two can be set — the gallery, and the lock and ban buttons on the build manifest.
- The weapon gallery's card and cursor effect were extracted so both galleries share them. Cards are memoised and the hover effect measures at most once per frame, which is what keeps a grid of several hundred parts responsive.

### Fixed
- **EED label**: The stat card was titled "EED (Overswing)" whatever the value, so a healthy build read as if it overswung. It now says "No overswing" at EED ≥ 0 — the same threshold that already picked the value's colour, so the two cannot disagree.
- **A part could be both required and banned**: The build manifest's lock and ban buttons each edited their own list without checking the other, which forced the part in and out at once and made the solve infeasible.

## [v2.11.1] — 2026-09-01

### Added
- **Frontier detail control**: Explore's sweep granularity was hardcoded, so the only way to get a denser frontier was to edit the source. It is now a slider in the Trade-off Strategy card. Both bounds come from the solver rather than being picked by eye: `explorePareto` ignores anything below 10, and the ceiling of 81 is the widest ergonomics range across all 171 weapons (SVDS 7.62x54R, 10..91; median 33) — past it the step size hits its one-unit floor and further steps cannot add a point. Cost scales with steps × weapons, so a fine sweep over a large comparison is noticeably slower; Cancel is available throughout.

## [v2.11.0] — 2026-09-01

### Added
- **Weapon gallery picker**: The sidebar's two filter dropdowns and searchable list are replaced by a modal card grid — grouped by caliber or class, searchable, with the category/caliber filters moved inside it. Each group header has a Select all (confirmed past 12 weapons). The sidebar now shows the current pick, which is itself the control that opens the gallery; Explore shows its picks as a compact square tile tray with a Clear all.
- **Build detail from Explore**: Clicking a point on the trade-off chart pins a panel with that build's attachments, prices, and icons. The results list gained a per-point "View build" opening the full manifest in a drawer. The data was always present — an ExplorePoint carries its whole item list — it just had nowhere to be shown.
- **Run cancellation**: An in-flight multi-weapon comparison can be stopped. Points already collected stay on screen. The in-flight weapon still finishes, since HiGHS has no abort channel.

### Changed
- **No cap on compared weapons**: Explore was limited to six, enforced both in the UI and again as a silent truncation at solve time. Both are gone.
- **Explore results restructured**: One expandable row per weapon instead of one per frontier point — 16 weapons went from 120 rows across 8 pages to 16 rows with no pagination — showing each weapon's frontier size, best ergo, lowest recoil, and cheapest price. The list collapses, and when collapsed its header carries the weapon swatches, replacing the chart legend that clipped at 15+ series. The plot is measured from the panel's remaining space, so collapsing the list gives the room to the chart.
- **Caliber names**: `545x39` and `1143x23ACP` become `5.45x39` and `.45 ACP`, ordered sensibly rather than by string collation, which sorted 545 after 127.

### Fixed
- **Duplicate series colours past six weapons**: The chart palette held exactly six colours and wrapped, so weapon 7 drew in weapon 1's colour once the cap was lifted. Colours beyond six are now generated by farthest-point selection in CIE HCL, keyed to a weapon's position in the run so they stay stable as results stream in. Closest pair on the worst case improved from ΔE 8.0 to 19.5 at 24 series, with gamut clipping down from 9 entries to 0.
- **Cancel unreachable before the first weapon returned**: The empty-results view had a loading-locked Solve and no Cancel, so the longest wait in a run — and an all-infeasible run — could not be stopped.
- **Cancelled vs superseded runs**: A superseded run no longer writes its stale results over the run that replaced it.
- **Pinned build panel**: Survives the streaming updates of a multi-weapon run instead of closing on each one, and clears when a resize moves the plot out from under it.
- **Select all confirmation** rendered in default light on a dark app, via antd's unthemed static modal.

## [v2.10.3] — 2026-08-30

### Performance
- **Compact Tchebycheff LP Formulation**: Streamlined the Augmented Tchebycheff Scalarization MILP formulation by folding normalized gap definitions and augmentation terms directly into the minimax bound inequalities and objective vector. Eliminates dozens of auxiliary continuous variables (`g_e, g_r, g_p, rec_tot, pri_tot, ee_tot`) and equality constraints, reducing Tchebycheff solve latency by $\sim 2\times$ ($\sim 260\text{--}480\text{ ms}$ vs $\sim 500\text{--}950\text{ ms}$) with $100\%$ mathematical equivalence.

## [v2.10.2] — 2026-08-30

### Performance
- **Single-Pass EvoErgo Solver**: Replaced the 4–6 step multi-$k$ iterative tangent grid sweep in `solveEvoErgo` with a closed-form weapon-specific tangent estimator $k^*(E_{\text{base}}, b) = \text{eedTangentK}(\min(95, E_{\text{base}} + 25), b)$. Resolves EvoErgo optimization in a single LP pass, reducing solve latency by $\sim 9\times$ ($\sim 60\text{--}80\text{ ms}$ vs $\sim 500\text{--}800\text{ ms}$) and reducing combined EvoErgo + Tchebycheff solve time by $\sim 10\times$ ($\sim 350\text{ ms}$ vs $\sim 3{,}000\text{ ms}$) with $95.5\%$ exact match across all weapons.

## [v2.10.1] — 2026-08-26

### Fixed
- **Bare receiver ignored trader availability**: The naked-gun base was priced from the weapon's cheapest trader offer without any availability filtering, so trader loyalty levels and disabled traders never gated it — every mod and preset was filtered, the receiver alone was not. A build could include a receiver the configured traders do not sell. The base now resolves through the same availability path as mods and presets, in both the solver and the results panel. **Builds can now cost more, or become infeasible, under restricted trader settings — that is the corrected answer.** Example: with Mechanic disabled, the M4A1 previously used their ₽22,997 receiver anyway; it now falls back to a purchasable preset at ₽218,143.
- **Unpurchasable guns**: A weapon with no trader offer now reports price 0 / `not_available`, matching how presets already reported it, instead of a 999999999 placeholder that downstream availability checks read back as a real, purchasable price.

## [v2.10.0] — 2026-08-25

### Added
- **Multi-weapon Explore comparison**: Pick 1–6 guns in the same Select Weapon card with +/− tags (one gun is just n = 1). Their Pareto frontiers overlay on one trade-off chart under shared trader, budget, and trade-off settings. Mod include/exclude is shared across the selected weapons. The table and EFTForge export follow the selected point's weapon.

### Fixed
- **Optimize mod catalog**: Optimize include/exclude, magazine, and MOA lists stay on the selected gun. Explore unions mods only for the compare-set filter.
- **Required mods on compare**: A required item or category a gun cannot take makes that gun infeasible instead of being silently ignored.
- **Explore selection state**: Explore keeps an explicit weapon id list (n = 1 is `[id]`, not a null alias of Optimize). Include/exclude resets when the first tagged Explore gun, game mode, or language changes.
- **Explore run isolation**: A newer Run Analysis ignores stale solves. Worker errors toast a partial warning without also saying complete. Guns with no feasible front are named.
- **Compare status line**: Shows how many of the requested guns returned a frontier, plus Optimal/Feasible on those points. Auto-precision is only tagged for a single-gun run.

## [v2.8.1] — 2026-08-25

### Fixed
- **Docker Multi-Arch Build Performance**: Added `--platform=$BUILDPLATFORM` to the Dockerfile frontend build stage so static assets compile natively on the runner host architecture (`amd64`), eliminating QEMU user-mode emulation deadlocks and 6-hour execution hangs during `npm ci` on `linux/arm64`.
- **CI Workflow Execution Timeout**: Added `timeout-minutes: 15` to the Docker build GitHub Actions workflow to prevent indefinite runner hangs.

## [v2.8.0] — 2026-08-24

### Added
- **Sweet Spot Mode (Augmented Tchebycheff Scalarization)**: Solves for balanced, non-convex Pareto configurations (min max(λ_i · g_i) + ρ ∑ λ_i · g_i) relative to the weapon's 3D Ideal Point (z*_E, z*_R, z*_P). An empirical sweep across weapons (M4A1, AK-74N, MP7A2) confirmed that 45%–61% of all non-dominated optimal builds sit inside non-convex indentations that linear weighted sums mathematically skip.
- **Prevent Overswing Hard Constraint**: Enforces that the build's weight stays strictly below the aim overswing threshold for its ergonomics (Weight ≤ Threshold(E_eff) ⟺ EED ≥ 0). Implemented via exact first-order tangent cutting planes without introducing binary variables, solving in < 15ms.
- **Equipment Ergonomics Modifier (b) Percentage Input**: Integrated EFTForge's loadout penalty formula (E_eff = Ergo_raw · (1 + b)), allowing players to configure a -40% to 0% penalty for equipped body armor, helmets, and backpacks to ensure zero overswing in real combat loadouts.
- **Live EED Indicator Card**: Added an `EED (Overswing)` color-coded card (+green / -red) in the optimization results overview alongside EvoErgo.
- **AUGMECON2 Accelerated 2D Pareto Exploration**: Upgraded the Explore Tab from static grid slicing to Augmented ε-Constraint with Slack-Bypass, skipping flat empty plateaus and discovering 2.5×–3.5× more distinct tradeoff builds across the curve.
- **Interactive Guide & Methodology Modal**: Added a comprehensive documentation modal (`width="min(94vw, 1080px)"`) accessible from the footer, featuring clean i18n localization and KaTeX LaTeX mathematical typesetting for weapon mechanics, ballistics math, and optimization algorithms.
- **Vite `manualChunks` Vendor Splitting**: Modularized vendor chunks (`antd-vendor`, `chart-vendor`, `react-vendor`, `i18n-vendor`, `katex-vendor`), compressing the core application bundle to only $39\text{ kB}$ gzip and eliminating chunk size warnings.
- **Automated Test Suites**: Added `frontend/test_tchebycheff.ts` and `frontend/test_prevent_overswing.ts`.

## [v2.7.0] — 2026-08-24

### Added
- **EvoErgo (weight-adjusted ergonomics) optimization mode**: When toggled on, the ergonomics weight optimizes weight-adjusted ergonomics instead of raw ergonomics. The solver incorporates a weight penalty into the linear objective to model the real in-game ergonomics vs weight tradeoff (derived from SpaceMonkey37's research on aim-down-sights overswing and turning dynamics).
- **EED tangent $k$-sweep solver (`solveEvoErgo`)**: EFTForge's EvoErgoDelta metric ($\text{EED} = (100 - 0.015 \times (100 - \text{ergo})^2) - 15 \times \text{weight}_{\text{kg}}$) is quadratic and non-linear. The solver runs a candidate sweep over tangent exchange rates $k \in \{15, 10, 7.5, 5.6\}$ and the exact tangent slope $k(E) = 0.03(100 - E) + 15$, returning the globally optimal build that maximizes true quadratic EED.
- **EvoErgo metric display**: Optimization results now display the community standard **EvoErgo** score ($\min(100, \text{ergo}) - 15 \times \text{weight}_{\text{kg}}$) in the stats overview cards alongside raw ergonomics, recoil, weight, price, and MOA.
- **EvoErgo UI toggle**: Added an On/Off segmented switch with an informative tooltip in the Priority Weights panel. The preference is automatically saved to browser local storage.
- **Translations for all 16 locales**: Added localized labels and tooltips for EvoErgo across all supported languages (cs, de, en, es, fr, hu, it, ja, ko, pl, pt, ro, ru, sk, tr, zh).
- **EvoErgo verification test suite (`frontend/test_evoergo.ts`)**: Automated test verifying solver optimality, raw-ergo vs EvoErgo tradeoff properties, sweep dominance, and stat calculations across benchmark assault rifles and sniper rifles.

## [v2.6.0] — 2026-08-12

### Fixed
- **Data loading works again.** The tarkov.dev GraphQL API has answered every request with `422 GraphQL server unavailable` since 2026-07-21 ([the-hideout/tarkov-api#474](https://github.com/the-hideout/tarkov-api/issues/474), still open upstream with no ETA), which left the app unable to load any weapons or mods at all. Data now comes from the tarkov.dev **JSON API** (`json.tarkov.dev`) — the same source tarkov.dev's own site reads — via a new adapter that reshapes those documents into the exact shape the old GraphQL queries returned, so the solver and every extractor are untouched. GraphQL is kept as an automatic fallback in case it comes back. The new path is also lighter: ~1.3 MB brotli instead of ~16.7 MB raw, with a full cold load in under a second.
- **Ref's loyalty level is now respected.** Ref was missing from the trader config, so `traderLevels[vendor] ?? 4` silently treated it as LL4 — the optimizer could hand you a build requiring a Ref LL4 barter (for example a ₽122k AK-74 Hexagon Wafflemaker suppressor) with no way to say otherwise. 26 mods are purchasable only through Ref.

### Added
- **Loyalty level control for Ref** in Market & Trader Access, named in all 16 locale files to match the other traders (English trader names throughout).
- **An "Off" option on every trader's level selector**, to exclude that trader from a build entirely. Disabled traders are shown struck through, and the choice persists across reloads.

## [v2.5.5] — 2026-04-20

### Added
- **Force-refresh data button** (top-right reload icon, mobile menu entry): clears the browser's IndexedDB game-data cache and terminates the in-memory solver worker, then reloads the page so all data is re-fetched from tarkov.dev. Useful when a stale cache produces odd builds or when the project wants to pick up fresh wipe data without waiting for the 1-hour TTL to expire. Translations added for all 16 locales.

### Fixed
- **Performance preset weights changed from (50, 50, 0) to (48, 48, 2)** to break objective-function degeneracy. With `price_weight = 0`, any two builds that only differ in expensive negative-ergo / low-recoil parts (e.g. M203 + 20" barrel vs lighter layouts) had identical objective values after tie-breaker, so HiGHS could return wildly different solutions across WASM runtimes (observed: Chromium → 46.5 ergo / 47.4 recoil V, Firefox → 0.5 ergo / 40.2 recoil V on the same M4A1 LP). The 2% price nudge is small enough to preserve the "recoil + ergo" intent but large enough (≈ ₽7M swing on typical builds) to pick a single deterministic optimum.

## [v2.5.4] — 2026-04-20

### Fixed
- **Optimization no longer fails with `Unable to read LP model` on most assault rifles** (AK-74, M4A1, AKM, AK-74M, and any weapon whose reachable-mod tree contains a self-referencing conflict). Tarkov.dev's data lists a few items in their own `conflicting_items` array, so the LP builder emitted `conf_N: x_i + x_i <= 1`, and HiGHS's CPLEX LP reader rejects duplicate columns in a constraint row, aborting the whole parse. Added a `cid === iid` guard in the conflict loop so self-conflicts are silently dropped. Smaller rifles (e.g. AKS-74U) coincidentally avoided the bug because the self-conflicting item wasn't reachable from them. Unrelated to the v2.5.x MOA work — latent since the conflict loop was introduced.

## [v2.5.3] — 2026-04-19

### Fixed
- **MOA values now match in-game display**. The conversion factor from BSG's internal `centerOfImpact` units to displayed MOA was wrong: we multiplied by 100, but the correct empirical factor is ≈ **34.3** (the widely-cited Tarkov community constant). Final MOA values were therefore ~2.9× too high — e.g. VPO-215 with its long/short barrels showed 4.10/6.00 on the site vs the real in-game 1.55/2.06; M700 barrels showed 1.41–2.35 vs the real sub-1. Added `MOA_K` constant in `lpBuilder.ts`, updated the LP big-M constraints (per-barrel + fallback + fixed-barrel), the final-stats display formula, and the weapon/barrel `base_moa` fields returned by the worker.
- Reverted a prior incorrect hypothesis that barrel COI *adds* to weapon intrinsic COI — BSG actually *replaces* when a replaceable barrel is installed, so `effectiveBaseCOI = barrelCOI > 0 ? barrelCOI : weaponCOI`.
- **Max MOA slider's displayed min no longer renders an infeasible cap**. Previously the exact floor was rounded to 2 decimals with `Math.round` — e.g. M700's true floor 0.4836 displayed as 0.48, but setting `maxMOA = 0.48` was infeasible. Switched to `Math.ceil` so the slider's leftmost position is always reachable (costs +0.005 MOA of display precision). Removed a re-flooring pass inside `WeightAdjuster` that undid the ceiling.

### Changed
- Result stats card now shows MOA with 3 decimal places (was 2), so small accuracy differences between mod choices are visible.
- Removed the orange base-MOA tick from the Max MOA slider — for weapons with replaceable barrels the intrinsic value isn't reachable anyway, and showing it cluttered the slider.

## [v2.5.2] — 2026-04-18

### Fixed
- **Exact MOA floor now correctly reports the true minimum** for weapons like M16A1/ADAR where accuracy-boosting mods exist deep in the slot graph. Previously the floor-finder used linear cap-tightening (0.005 per step, 12 iterations) which stalled well above the true minimum on weapons where the seed solve starts far from the floor. Switched to binary search between `[0, seed]`, converging in ~log₂ iterations — M16A1 now reports 2.34 instead of 3.0.
- **Max MOA constraint is now correctly enforced when the LP skips all COI-barrel mods**. Previously, for weapons where the barrel slot is optional and replacement barrels carry a `centerOfImpact`, the big-M constraints only bound *when* a COI-barrel was installed. If the LP chose to skip every COI-barrel (using the intrinsic COI instead), the constraint became vacuous and the user's cap could be silently violated. Added a fallback constraint using the weapon's intrinsic COI, guarded by the sum of barrel indicator variables so it only binds when no COI-barrel is installed.

## [v2.5.1] — 2026-04-18

### Fixed
- **Docker image no longer restart-loops on IPv6-enabled hosts**: nginx now listens on both IPv4 (`listen 80`) and IPv6 (`listen [::]:80`), and the container's HEALTHCHECK probes `127.0.0.1` instead of `localhost` to avoid IPv6 resolution ambiguity. Previously, on Docker daemons with IPv6 enabled, the healthcheck could resolve `localhost` to `::1`, fail against the v4-only nginx, mark the container unhealthy, and trigger a restart loop.
- Removed unused `constraints.reset` key from 14 non-en/zh locale files.

## [v2.5.0] — 2026-04-18

### Added
- **Max MOA constraint now honors replaceable barrels**: For weapons like the VPO-215 and M700, swapping to a different barrel correctly changes the displayed MOA and the hard-constraint limit uses the installed barrel's `centerOfImpact` (not the weapon's intrinsic one). LP uses an exact big-M per-barrel formulation.
- **Exact slider floor toggle** (new "精确下限" / "Exact slider floor" row under Max MOA): when on, the slider's minimum is computed by actually solving for the lowest achievable MOA (respects slot reachability, conflicts, and barrel-specific compatibility). When off, the minimum is a theoretical per-category estimate that may not be reachable in practice. Toggle state persists to localStorage.

### Fixed
- Slider range no longer includes the weapon's intrinsic `centerOfImpact` for weapons with a required replaceable-barrel slot — the intrinsic value is never reachable in those cases.
- Displayed final MOA now correctly reflects the installed barrel's COI instead of always using the weapon's intrinsic value.

## [v2.4.3] — 2026-04-17

### Added
- **Docker self-hosting support**: Multi-architecture (`linux/amd64`, `linux/arm64`) Docker images are now built and published to GitHub Container Registry on every release tag. Pull with `docker pull ghcr.io/ahaimk01/tarkov-optimizer-frontend:latest` — see README for the full quick-start recipe.
- Dockerfile and nginx config in `frontend/` support SPA fallback routing, correct WASM MIME handling, and tiered caching (immutable for hashed assets and `.wasm`, no-cache for locales and CHANGELOG).

## [v2.4.2] — 2026-04-12

### Fixed
- Language selector flags now render as SVG images (via `flag-icons`) instead of Unicode emoji, fixing broken display on Windows Chrome.
- Ternary plot (triangle weight picker) click and drag now works correctly in Chrome — dot no longer follows cursor on hover, only responds to click/drag.
- Fixed broken JSON syntax in 14 locale files (missing commas in constraints section).

## [v2.4.1] — 2026-04-12

### Added
- Mod categories now use **handbook categories** from the Tarkov.dev API, showing proper pluralized names (e.g. "Suppressors", "Magazines") instead of raw BSG category paths.
- Build result items display full handbook hierarchy path (e.g. "Weapon parts & mods > Functional mods > Suppressors") with leaf name shown in compact mode.

### Changed
- ModFilter category dropdown now uses antd built-in search filtering with inline +/- buttons per option.

### Fixed
- Fixed "Exclude dogtag barters" checkbox having no effect — the `barterExcludeDogtags` parameter was not passed to `getAvailablePrice` during LP construction.

## [v2.4.0] — 2026-04-11

### Added
- New **Table View** mode for results, providing a high-density spreadsheet layout for power users.
- Persistent view state (Detailed/Compact/Table) saved to local storage.
- Interactive Lock/Ban buttons directly inside the result table.
- New i18n keys for stats labels, units, and tooltips across the app.

### Changed
- Refactored mobile item cards for improved readability and vertical alignment.
- Updated accuracy (Acc) tag colors to Orange to distinguish them from Recoil (Green).
- Global footer now uses bullet separators and flex-wrapping to prevent layout orphans.

### Fixed
- Fixed missing `useTranslation` import in manifest components.
- Removed nested scrollbars in result containers to restore clean native browser scrolling.
- Locked price/trader columns in table mode to prevent horizontal layout shift.
- Translated ~25 untranslated UI keys (table headers, tooltips, lock/ban labels, barter labels) across all 14 non-English locales.
- Translated `ui.on`/`ui.off` toggles for all locales (was showing English "On"/"Off").
- Added missing `trader` section to 14 locale files.
- Fixed ternary plot vertex label showing preset name ("纯后坐") instead of axis label ("后坐").
- Fixed zh.json explore constraint labels still in English (limit_price, limit_recoil, limit_ergo).
- Removed unused imports (Tooltip, Switch, Select) causing TypeScript build failures.

## [v2.3.1] — 2026-04-10

### Fixed
- Fixed bug where tags would overlap horizontally with UI items when displayed in single-column on extremely small screens
- Safely drop to single-column earlier on narrow displays to prevent component squishing

## [v2.3.0] — 2026-04-10

### Added
- MOA stat card in optimize and gunsmith results — computed from weapon center of impact + mod accuracy modifiers
- Max MOA (Spread) hard constraint with weapon-specific slider range (best/base/worst marks)
- Accuracy (Acc) and sighting range tags on item rows alongside ergo/recoil
- Lock/ban buttons on result items to quickly require or exclude mods in next optimization
- Card-based item layout in detailed mode with 64x64 item icon, trader portrait, weight tag, price tag
- Retained items section moved into preset card as collapsible
- Category path shown under item name (e.g. "Gear mod > Magazine")
- "Hard Constraints" as a separate collapsible panel

### Changed
- Renamed "Level Config" to "Market & Trader Access"
- "Using Preset" label now shows "Naked Receiver" for naked gun builds
- Compact mode renders as slim single-line rows with horizontal lock/ban buttons

## [v2.2.1] — 2026-04-10

### Added
- Item tooltips with hi-res image, category path, weight, and capacity
- Preset tooltips with large weapon image
- Accuracy (MOA) and sighting range shown as inline tags on item rows
- Weight column in item rows
- Category path shown under item name (e.g. "Gear mod > Magazine")
- Lock/ban buttons on result items to quickly require or exclude mods in next build
- Two-column item grid layout on non-mobile screens
- Column divider line between item grid columns

### Changed
- Redesigned preset card — compact row layout with trader icon
- Use transparent-background images (image512px) instead of dark-bg icons
- Disabled light themes and auto mode — dark-only for now (item images need dark backgrounds)
- Default theme set to Dark OneDark

### Fixed
- Preset-retained items no longer show misleading trader source and price

## [v2.2.0] — 2026-04-10

### Added
- Barter trade support — toggle "Barter Trades" in Level Config to include barter-only items in optimization
- Barter cost calculated as flea market value of required trade-in items
- Barter source indicator — gold "B" badge on trader icons for barter-sourced items
- Barter requirement tooltip — hover to see trade-in items, counts, and flea prices
- Barter support for weapon presets (preset-only barters now selectable)

### Changed
- Preset-retained items no longer show a misleading trader source and price — they display "—" since they're included with the preset
- Version tag in header now shows full version (v2.2.0) instead of just "v2"

### Fixed
- Weapon search now accepts spaces (merged from community PR #5)

## [v2.1.2] — 2026-04-07

### Fixed
- Min magazine capacity defaults to Off instead of 30
- Switching weapons resets min magazine capacity to Off

## [v2.1.1] — 2026-04-07

### Changed
- Min magazine capacity: merged toggle switch into slider with "Off" tick at 0
- Synced missing i18n keys across all 16 locale files
- Added i18n sync step to release workflow in CLAUDE.md

## [v2.1.0] — 2026-04-07

### Added
- Min magazine capacity constraint with ticked slider showing valid capacities per weapon
- EFTForge export button for each Pareto frontier result in Explore tab
- Axis labels and uniform tick spacing on Explore scatter chart
- Optional budget limit for the ignored variable in Explore (e.g. cap price while exploring Ergo vs Recoil)
- Changelog modal accessible from footer

### Changed
- EFTForge buttons now open builds directly via URL parameter (`?build=<code>`) instead of clipboard
- Explore tradeoff labels from "Ignore X" to "X optional"
- Version management with semantic versioning (v2.1.0)

## [v2.0.0] — 2026-04-06

### Added
- **Web app** — full browser-based solver using HiGHS WASM, deployed to GitHub Pages (no backend required)
- EFTForge integration — export optimized builds with one click
- Solver precision mode (fast / precise / auto)
- Weight presets (pure recoil, pure ergo, balanced, budget, performance, recoil focus, ergo focus)
- Ternary plot for 3-way weight adjustment with slider toggle
- Dark / light / AMOLED theme support
- PvP / PvE game mode toggle
- 16 language support (en, ru, zh, es, de, fr, it, ja, ko, pl, pt, tr, cs, hu, ro, sk)

### Changed
- Solver ported from Python OR-Tools CP-SAT to HiGHS WASM LP (runs entirely in browser)
- Migrated to React 19 + Ant Design v6
- UI overhaul across all tabs

### Fixed
- Naked gun pricing (price=0 bug)
- LP builder numerical stability and FiR mod availability
- Solver buy-variable price accounting
- HiGHS WASM memory and gzip streaming corruption
- Trader icons and favicon path resolution
