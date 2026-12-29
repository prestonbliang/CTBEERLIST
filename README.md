# Tapboard

A beer list for the restaurant TV, the website and guests' phones. Staff change it once, from a phone.

| Page | Address | Who it's for |
| --- | --- | --- |
| TV | `/` | The TV's web browser |
| Staff | `/staff` | Whoever changes kegs. Needs the staff code or the sign |
| Menu | `/menu` | Guests, the restaurant's website, and printing. Read only |

## Replacing Untappd's Digital Menu

1. Open the staff page and press **Load those 34 beers**. That's the restaurant's own list from its website on December 24, 2026, in `starter.json`: taps, prices, glasses, the $6 'til 6 labels, and two bottles. Logos fill in by themselves over the next minute.
2. Fix whatever has changed since. The website showed One Louder with no tap number, between 4 and 6, so it's on tap 5 here. 7th Anniversary IPA and Pucker Up, Pumpkin had no ABV.
3. Open the TV address on the TV.
4. In the Wix editor, open the Drinks page and click the box holding the Untappd list. If it asks for a website address, replace it with your `/menu` address. If it asks for code, delete that box and add **Embed Code > Embed a Site** in its place, then enter the address. Do the same in the mobile editor, then publish.
5. Run both for a week, then cancel Untappd.

## Try it free on Vercel

Vercel's free plan is for personal, non-commercial use, so this is for trying it out. Move to Option 1 or 2 before a restaurant relies on it.

1. At https://vercel.com/new, import this repository. Leave the build settings alone.
2. Under **Environment Variables**, add `STAFF_CODE` with 16 random numbers. This is the staff password. Then deploy.
3. In the project, open **Storage** and create an **Upstash Redis** database on the free plan, in a US West region if you're on the West Coast. Connect it to this project and keep the suggested variable names.
4. Open **Deployments** and redeploy the latest one, so it picks up the database.
5. Open your project's address with `/staff` on the end, enter the code, and go to **Setup**. Add your Catalog.beer key under **Beer lookup**.

The TV address is the project's address on its own. On Vercel the TV checks for changes every 12 seconds, which keeps one or two TVs inside the free limits. If the staff code is lost, change `STAFF_CODE` and redeploy.

## Option 1: host it online for the restaurant

Nothing runs at the restaurant except the TV's web browser. These steps use Render, about $7.25 a month in December 2026.

1. Put the contents of this folder in a **private** GitHub repository, with `render.yaml` at the top level.
2. Open https://dashboard.render.com/blueprint/new?repo=https://github.com/prestonbliang/CTBEERLIST and sign in with GitHub. It reads `render.yaml`, which sets up the app and a 1 GB disk for the list and pictures.
3. When it's live, open the service's **Logs**. They show the TV address, the staff address and a 16-number staff code. Treat the code like a password.
4. Open the staff address, enter the code, and go to **Setup**.
5. Moving from Vercel? On the old staff page use **Setup > Save a backup**, then **Load a backup** on this one. Otherwise follow "Replacing Untappd's Digital Menu" above.
6. Print the sign and put it behind the bar. Scanning it signs staff in.
7. Open the TV address in the TV's web browser, full screen. Turn off the sleep timer and screensaver.

To use your own address, such as beers.commontheorysd.com: in Render, open the service's **Settings > Custom Domains**, add it, then create the DNS record Render shows you where the domain's DNS is managed (for a Wix domain, **Domains > Manage DNS Records**). Once it verifies, add an environment variable `TAPBOARD_URL` with `https://beers.commontheorysd.com`, so the QR signs use it, print them again, and change the TV and Wix to the new address.

To use another host, it needs Python 3.8+, a disk that survives restarts, HTTPS and exactly one running copy. Set `TAPBOARD_URL` to the https address and `TAPBOARD_DATA` to a folder on that disk.

If the restaurant's internet drops, the TV keeps showing the last list, even if it's switched off and on again, and says so in small print after three minutes. This needs a TV browser from about 2018 or later that has opened the page once.

## Option 2: run it at the restaurant

There's no monthly cost, but one computer has to stay on, on the private Wi-Fi. A Raspberry Pi, an old laptop or a mini PC all work with Python 3.8 or newer.

1. Copy this folder onto that computer.
2. Start it:
   - Raspberry Pi or Linux: `sh install.sh` (it then starts by itself whenever the computer turns on)
   - Windows: double-click `start-windows.bat`
   - Mac: `python3 server.py`
3. It prints a TV address, a phone address and a PIN. Then follow steps 4 to 7 above.
4. In your router, give that computer a fixed address (often called "DHCP reservation"). If its address changes, the TV page and the sign stop working.

Don't open this version to the internet or the guest network. Use option 1 for that.

## What staff do

- **A keg runs out:** touch the tap, touch *Swap for a new beer*, type the name, touch the beer, check the prices, touch *Put it on the TV*.
- **Nothing to replace it:** touch the tap, then *Keg is empty, take it off*.
- **A mistake:** touch *Undo*.
- **Bottles and cans:** the *Bottles* page works the same way. They show on the menu page; to add them to the TV, turn on *Look > Bottles and cans*.
- **A label such as "$6 'til 6" or "Last keg":** touch the tap, then *Change details, label or logo*.

## Following the tap sheet

The board can follow the bar's own spreadsheet. `read_sheet.py` turns the sheet's **Draft Inventory** tab into `tapsheet.json`, and the app applies that file the next time a TV checks in after a deploy. A scheduled Claude task does this several times a day; by hand it's:

```
pip install openpyxl
python3 read_sheet.py "CT Bar Inventory_Draft Only.xlsx"
python3 read_sheet.py --check
git commit -am "Tap sheet" && git push
```

- **Only changed taps change.** If staff swap a beer on a phone, it stays until that tap's line on the sheet changes.
- **OPEN** takes the beer off. **A tapped date** at the end of the line, such as 12/26, means the beer is pouring, whatever its color. **Green** without one (not delivered yet) and blank lines leave the tap alone. **Orange** adds the "$6 'til 6" label. The color that counts is the one you see on the beer's name, even when the cell under it is set to another.
- **Back-ups.** Beers in the sheet's **BACK-UP** columns whose text is **black** appear under **Back-ups** on the staff page, so prices can go in before the keg is tapped. They go on the TV with the beer. Until then a back-up shows on no TV. Green ones might not be here yet, and the "$6 Til 6 - Good beer options" list lower in the second column is a wish list, so both are left out. `--set backup-3 name="..."` settles one that can't be matched.
- **S2 to S8** on the sheet are taps **A to G**.
- **Prices aren't on the sheet, and a price staff entered is never replaced.** It stays when the sheet's line changes, when the beer moves taps and when it comes back. A happy hour tap with no prices gets the happy hour prices. Anything else goes up without prices until staff open it, check the suggestion and touch **Save changes**.
- The staff page says what the sheet changed, with an **Undo**.
- `read_sheet.py` won't guess: a beer it can't match has to be settled with `--set` before `--check` says READY. If nobody can tell which beer it is, `--hold` leaves that tap on the TV as it was.
- **Mistakes on the sheet:** `--check` lists taps that need a person, such as a green beer with a tapped date, a missing date or a missing ABV, and says each one only once. If more than 5 taps go OPEN or blank at once, more than 12 change at once, or the sheet can't be read, it says STOP and the TV stays as it is. `--force` goes ahead after a person has confirmed the sheet is right.
- `--live 4 25`, after publishing, checks that those taps reached the TV and whether they have prices.
- Keg costs never go in the file, because this repository can be public.

Every tap on the sheet has its place on the staff page, open or not. Taps whose kind of beer on the sheet is Nitro sit under a Nitro heading there, and their beers get a Nitro label on the TV and the guest menu.

Orange on the TV means happy hour: only beers labeled "$6 'til 6" get an orange tap block and orange prices. Every other tap block is red, with white prices.

## Good to know

- Search uses `beers.csv` and `more.csv`, lists built into the app, so it's instant and uses no lookups. See below.
- Beers that aren't on that list can be searched online (slower), or typed in once. The app remembers them.
- There are no ratings in the data, so type those in under *Change details, label or logo*.
- Logos come from the brewery's own website. If one is wrong or missing, pick another or add a photo.
- To back up, use **Setup > Save a backup**. Render also keeps daily snapshots of the disk for a week.
- Glass sizes are set near the top of `server.py`, in `POURS`: 5, 8, 13, 16 and 32 oz. On the TV, 13 oz prices share the pint column and say so.
- The TV page is public when hosted online, like a menu. Only someone with the code or the sign can change it.

## The built-in beer list

`python3 get_beers.py` downloads whole breweries from Catalog.beer into `beers.csv`: San Diego first, then well-known and California breweries. Each brewery takes one of the 1,000 free monthly requests, and it stops before they run out. Then commit and push `beers.csv`.

- Run it again every month or two for new beers, or to carry on where it stopped.
- To make sure a brewery is included: `python3 get_beers.py "Some Brewery"`

### More beers, from official lists (free)

`python3 more_beers.py` adds beers Catalog.beer is missing. It opens three pages; save one file from each, then press Enter:

- **California:** every beer on the state's price list, cleaned up monthly by Matthew T. Cole (Cal Poly). Names and breweries, no ABV.
- **Kansas and Colorado:** beers registered there, with their ABV.
- Optional extras, same steps as Colorado: New York, Ohio, Illinois, Louisiana, Minnesota, New Mexico, Oklahoma, Kentucky, Arkansas, South Carolina and South Dakota, at `https://ny.productregistrationonline.com/activebrands` and so on. Put the export in Downloads and it's picked up.

`python3 get_beers.py` then goes for the breweries on those lists whose beers still have no ABV. Run `more_beers.py` once more afterwards.

It writes `more.csv`. Commit and push it. Run it again every month for new releases. When no list has an ABV the app says "ABV not on file" and staff copy it from the keg once. It never guesses.

The California files are shared "for research, teaching, and other public-interest uses". Matthew T. Cole agreed in December 2026 to their use in this restaurant's beer list. Keep his reply, and keep his credit on the staff page. Ask him again before using the files for anything else, such as selling this app to other restaurants. The records underneath are the state's own: https://priceposting.abc.ca.gov/publicPricePosts

## Beers that aren't on the list (free)

- **One beer:** search for it with the brewery's name and press *Add "..." by ...*. The brewery and logo fill in, and a button opens Google so staff can read off the style and ABV. The app remembers it from then on.
- **Many beers:** paste them into **Setup > Add many beers at once**, one per line: `Beer | Brewery | Style | ABV`.

## Web lookup for new releases (optional)

No beer database has every new release. With a Claude API key, staff can press *Look it up on the web* when a beer isn't listed. It reads the brewery's site and shops, shows where the details came from, and staff confirm before it goes up.

1. At https://console.anthropic.com, create an account, buy the minimum $5 of credit, and leave automatic reload off.
2. Create an API key and paste it into **Setup > Web lookup**. Never put it in GitHub.

Each lookup costs roughly 2 to 4 cents, and only when someone presses the button. Without a key, staff type the style and ABV once and the app remembers the beer.

## Credits

Beer details: Catalog.beer, CC BY 4.0; Cole, Matthew T., California ABC Product Data Project (cleaned California Department of Alcoholic Beverage Control price postings); Kansas and Colorado Departments of Revenue active brands. Brewery list: Open Brewery DB, MIT. Fonts: Anton, Barlow Condensed, Kalam, Piedra and Zilla Slab, SIL Open Font License. QR code: qrcode-generator by Kazuhiko Arase, MIT. License texts are in `licenses`. Beer and brewery names and logos belong to their owners.
