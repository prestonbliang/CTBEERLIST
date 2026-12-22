# Tapboard

A beer list for the restaurant TV. Staff change it from their phones.

## Option 1: host it online (recommended)

Nothing runs at the restaurant except the TV's web browser. These steps use Render, about $7.25 a month in December 2026.

1. Put the contents of this folder in a **private** GitHub repository, with `render.yaml` at the top level.
2. In Render, choose **New > Blueprint** and pick that repository. It reads `render.yaml`, which sets up the app and a 1 GB disk for the list and pictures.
3. When it's live, open the service's **Logs**. They show the TV address, the staff address and a 16-number staff code. Treat the code like a password.
4. Open the staff address, enter the code, and go to **Setup**.
5. Turn on beer lookup. Make a free account at https://catalog.beer, create an API key, and paste it in.
6. Print the sign and put it behind the bar. Scanning it signs staff in.
7. Open the TV address in the TV's web browser, full screen. Turn off the sleep timer and screensaver.

To use another host, it needs Python 3.8+, a disk that survives restarts, HTTPS and exactly one running copy. Set `TAPBOARD_URL` to the https address and `TAPBOARD_DATA` to a folder on that disk.

If the restaurant's internet drops, a TV that is already showing the list keeps showing it. A TV that is restarted during an outage can't load the page until the internet is back.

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

## Good to know

- Lookups: Catalog.beer allows 1,000 free a month. Repeat searches are saved and don't count again.
- Lookup finds the beer name, brewery, style, ABV and IBU. It has no ratings, so type those in under *Change details, rating or logo*.
- Logos come from the brewery's own website. If one is wrong or missing, pick another or add a photo.
- To back up, copy the `data` folder. It holds the list, pictures, PIN and lookup key, so keep it private.
- Container sizes are set near the top of `server.py`, in `POURS`.
- The TV page is public when hosted online, like a menu. Only someone with the code or the sign can change it.

## Credits

Beer details: Catalog.beer, CC BY 4.0. Brewery list: Open Brewery DB, MIT. Fonts: Anton, Barlow Condensed, Kalam and Zilla Slab, SIL Open Font License. QR code: qrcode-generator by Kazuhiko Arase, MIT. License texts are in `licenses`. Beer and brewery names and logos belong to their owners.
