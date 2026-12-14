# Patchbay

Patchbay is a single-user Tauri 2 desktop planner for network cabinets. A versioned JSON document with the `.rackplan` extension stores one cabinet, its two faces, connections, colours, draft and work checklist. The Windows build uses the system WebView2 runtime.

## Start

Extract the Windows package and launch `Patchbay.exe` alongside `WebView2Loader.dll`. The app opens an example rack on first launch. Select **Open** to choose a project or a supported Excel workbook. On Windows, dropping a project onto the executable also opens it. **Project files → New empty project** starts a different installation.

An open project can be saved with **Ctrl+S**. **Ctrl+Shift+S** writes a separate copy. A session recovery copy is kept in the local WebView profile. Use the portable project file for backup and transfer.

## Operate the rack

- Empty rack units are shown as **Add device at U…** slots. Click one and pick what you are adding: 24 or 48-port patch panels, fibre panels, switches with or without SFP+ uplinks, routers, firewalls, servers, storage, PDUs, UPSs, cable managers, shelves or blank panels. The label (for example SW2), position and colour group are filled in; adjust them if needed. **Something else** lets you choose the port arrangement yourself. **Hide empty slots** collapses free space.
- Every port shows its label on the rack. Hover a port to light up the other end of its cable.
- **Patch cables** (or **P**) turns on patch mode: click a port, then the port it connects to. The cable is saved immediately using the cable type and colour chosen in the patch bar. Click an already patched port to move its other end. Switch **Front** / **Rear** in between to connect across faces. **Esc** cancels the current cable, a second **Esc** leaves patch mode.
- **Connect range** (or **R**) connects runs of ports one to one in label order, for example patch panel 1–24 to switch 1–24. The preview shows exactly which ports will be joined and stops at any port that is already in use.
- Select a port to see where its cable goes. The inspector offers **Connect to…**, **Move other end**, **Cable details** and **Disconnect**. **Choose from list** in the connection bar picks a destination by name, or records an end outside the rack.

## Configure a device and its ports

Double-click a device on the rack, or choose **Configure device** in the inspector, to open its page. Every change is saved as soon as you leave a field and can be undone with **Ctrl+Z**; there is no separate save step.

- **Device** holds the label, description, device type (pick from the list or type your own), colour group, face, position, height and depth. A position that overlaps another device is refused, and depth problems are shown under the fields.
- **Ports** shows the faceplate at a readable size, with each port's label, connector and cable colour. Click a port to select it, **Shift**-click to select a block, **Ctrl**-click to add or remove one, or click a row or column heading to select all of it. **Ctrl+A** selects every port, **Delete** removes the selection and **Esc** clears it.
- The panel on the right follows the selection. For one port: label, connector, condition, notes, where its cable goes (**Go to other end**, **Cable details**, **Disconnect** or **Connect on the rack**), **Insert gap before** and **Remove port**. For several ports: set the connector or condition for all of them, or **Renumber** them with a prefix and start number, row by row or column by column (switches usually number 1 above 2). Ports that are patched cannot be removed until they are disconnected.
- **Add ports** adds a numbered run (for example 4 × SFP+ named X1–X4) at the end of a row or in a new row. Clicking a dashed slot adds a single port there. **Add row**, **Add column**, the bin buttons beside each row and under each column, and **Remove empty edges** change the grid; **Arrange ports** resets it to a single row or odd/even rows. Drag a port to an empty slot to move it, or onto another port to swap them.
- **Duplicate** copies the device and its port arrangement without cables. **Remove device** also removes its cables.
- Select **Edit port** to set its condition to Working, Broken, Disabled or Unknown and add a fault note. Broken and disabled ports retain existing cable records and are excluded from new patches. **Port status** finds matching ports across both faces, including unpatched ones. Previously saved and imported ports start as Unknown.
- Use **Edit device** to set its position (lowest U) and height, or drag a device onto an empty slot. Rack occupancy is checked per face. Check front-to-rear depth clearance at the physical cabinet.
- **Show cables** draws every cable over the rack in its physical colour, or in the colour of its function when none is recorded.

## Tidy up and rewire

The **as-built** record is what is in the cabinet today. **Tidy up & rewire** checks it and lists what makes it messy: cables jumping many units, cables crossing the cabinet, leads much longer than needed, mixed colours, missing cable managers, patched broken ports and unplaced devices. **Show** jumps to the device concerned.

**Create a tidy plan** builds a plan from the as-built record without changing it:

- Network equipment goes to the top. Each patch panel is mounted directly above the switch it has most cables to; a second panel goes directly below. Servers, storage and the UPS go to the bottom. Optional 1U cable managers are added between groups where there is space.
- Every cable keeps both of its ports, so no switch reconfiguration is needed.
- Each lead gets a stock length from the new positions plus the slack per lead, and one colour per function (by default blue or green per panel group, yellow for cameras, grey for servers, red for uplinks between network devices). Leads whose length, colour or type change are marked to buy.

The plan page then shows the rack before and after, with the cables drawn, and the change in total lead length, long jumps and problems. The **shopping list** counts the leads per length and colour plus new cable managers. The **work order** lists the job in a safe order: prepare (materials, labels, downtime, slack behind moving panels), unplug, move equipment, patch, then check and finish. Tick steps as you go and print it with **Print work order**; **Print cable labels** prints both ends of every cable.

You can also **Start an empty plan** and change the layout by hand: move devices and repatch cables on the rack while the plan is open. Ports and devices that differ from the as-built record are outlined in amber, and the work order follows your changes. While a plan is open, **View as built** shows the as-built record read-only. When the work is done, **Apply plan** makes the plan the new as-built record; **Discard plan** drops it.
- In **Cable details**, choose copper categories including Cat 5 and Cat 5e, an SFP-family DAC or AOC assembly, a multimode or single-mode fibre patch lead, or **Custom type**. Existing custom names are preserved. The selected type carries through to the cable list.
- **Rack settings → Cabinet** (also asked for in **New empty project**) records the physical cabinet: rack type (floor cabinet, wall cabinet, 4-post or 2-post open frame), mounting standard (19″ or 10″), height in U, outside width and depth, and the usable depth between the front and rear rails. Choosing a type fills in typical sizes. In a 10″ rack the device templates offer 10″ panels and switches.
- Every device can have a **Depth (mm)**; templates fill in a typical value to check against the datasheet. Patchbay warns when a device is deeper than the usable depth (or the outside depth minus 100 mm when the rail depth is unknown), and when a front and a rear device share rack units but are too deep to fit back to back. The rack check lists these problems and the tidy plan avoids back-to-back clashes.
- Enter the cabinet depth in **Rack settings**. Once both devices are placed, the estimate adds vertical travel and routing slack. A cross-face run adds one cabinet depth. **Cable length estimates → Measured cable path** can use the measured crossing instead. With unknown depth, the existing crossing allowance applies. The suggested stock length only updates a cable when you select **Use** and save it.
- **Connections → Print labels** prints both ends of each cable. **Cable list** groups material quantities. The operating system print dialog controls paper and printer options.
- Press **?** to see shortcuts. Keyboard editing and menus provide alternatives to dragging.

## Excel migration

The importer recognises the ServerSchrank illustrated layout with S, P and C device blocks in column B. It reads labels, cell fills, workbook notes and the colour legend. It keeps direct reciprocal matches as one connection. Unambiguous one-sided links are marked for review. Unresolved names, conflicts, pending cells and open ends remain traceable to their source cells. Checkbox values remain source annotations.

For the supplied project, S0-S3 and P1-P6 are front-facing. P7-P9 and C1-C3 are rear-facing. Cabinet height defaults to 24U, device height defaults to 1U, and positions start unplaced. Confirm all three at the cabinet. Imported cables start as existing stock and their physical colour and length are unspecified.

## Build from source

Install the Windows Tauri 2 prerequisites, including Rust, a linker and WebView2. From this folder run:

```powershell
cargo build --manifest-path src-tauri/Cargo.toml --locked --release
```

The release executable is built under `src-tauri/target/release` unless `CARGO_TARGET_DIR` overrides that path. For a Windows GNU build, ship the adjacent `WebView2Loader.dll` with the executable. The frontend in `web/` is embedded during compilation. It uses standard JavaScript and the bundled JSZip dependency. No frontend build or network access is needed to run the finished app.

The native layer handles project selection and atomic file replacement. The frontend owns model validation, device layout, workbook import, change comparison and print views.

[Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/)
