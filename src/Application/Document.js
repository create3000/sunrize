"use strict";

const
   $ = window .jQuery = require ("jquery"),
   electron           = require ("electron"),
   fs                 = require ("fs"),
   path               = require ("path"),
   X3D                = require ("../X3D"),
   Interface          = require ("./Interface"),
   Splitter           = require ("../Controls/Splitter"),
   TopBar             = require ("./TopBar"),
   Dashboard          = require ("./Dashboard"),
   Footer             = require ("./Footer"),
   Sidebar            = require ("./Sidebar"),
   ActionKeys         = require ("./ActionKeys"),
   Editor             = require ("../Undo/Editor"),
   UndoManager        = require ("../Undo/UndoManager"),
   ImageParser        = require ("../Parser/ImageParser"),
   VideoParser        = require ("../Parser/VideoParser"),
   AudioParser        = require ("../Parser/AudioParser"),
   CheckReleases      = require ("./CheckReleases"),
   Package            = require ("../../package.json"),
   _                  = require ("./GetText");

require ("jquery-ui-dist/jquery-ui");
require ("x_ite-sog-parser");
require ("x_ite-spz-parser/x_ite-spz-parser-123.js");
require ("x_ite-spz-parser/x_ite-spz-parser-4.js");
require ("x_ite-off-parser");
require ("x_ite-vrml1-parser");

module .exports = class Document extends Interface
{
   #replaceWorld;

   constructor ()
   {
      super ("Sunrize.Document.");

      // Globals

      this .config .global .setDefaultValues ({
         autoSave: true,
      });

      this .config .file .clear ();

      // Layout

      this .verticalSplitter   = new Splitter ($("#vertical-splitter"), "vertical");
      this .horizontalSplitter = new Splitter ($("#horizontal-splitter"), "horizontal");
      this .topBar             = new TopBar ($("#browser-top-bar"), this);
      this .secondaryToolbar   = new Dashboard ($("#secondary-toolbar"), this);
      this .footer             = new Footer ($("#footer"));
      this .sidebar            = new Sidebar ($("#sidebar"));

      // Prevent scrolling when Panel becomes larger.
      $("#vertical-splitter") .on ("scroll", () => $("#vertical-splitter") .scrollTop (0));

      // Splitter

      this .verticalSplitter   .snapToBorder = true;
      this .horizontalSplitter .snapToBorder = true;

      this .verticalSplitter   .handle .on ("position", () => this .verticalSplitterPosition ());
      this .horizontalSplitter .handle .on ("position", () => this .horizontalSplitterPosition ());

      this .verticalSplitter   .handle .on ("position",    () => this .updateBrowserSize ());
      this .horizontalSplitter .handle .on ("position",    () => this .updateBrowserSize ());
      this .verticalSplitter   .handle .on ("resizestart", () => this .startBrowserSize ());
      this .horizontalSplitter .handle .on ("resizestart", () => this .startBrowserSize ());
      this .verticalSplitter   .handle .on ("resizestop",  () => this .endBrowserSize ());
      this .horizontalSplitter .handle .on ("resizestop",  () => this .endBrowserSize ());

      this .footer .maximizeButton .on ("click", () => this .toggleFooterMaximize ());

      // Additional Parsers

      X3D .GoldenGate .addParsers (ImageParser, VideoParser, AudioParser);
   }

   /**
    *
    */
   async initialize ()
   {
      $("html") .addClass ([process .platform, "readonly"]);

      // Actions

      electron .ipcRenderer .on ("activate", (event, value) => this .activate (value));
      electron .ipcRenderer .on ("mute", (event, value) => this .setMute (value, true));

      $(window)
         .on ("focusin",  () => this .onfocus ())
         .on ("focusout", () => this .onfocus ());

      $(window) .on ("keydown", event => this .onkeydown (event));

      // File Menu

      electron .ipcRenderer .on ("open-files",       (event, urls)     => this .loadURL (urls [0])); // DEBUG
      electron .ipcRenderer .on ("save-file",        ()                => this .saveFile ());
      electron .ipcRenderer .on ("save-file-as",     (event, filePath) => this .saveFileAs (filePath));
      electron .ipcRenderer .on ("save-copy-as",     (event, filePath) => this .saveCopyAs (filePath));
      electron .ipcRenderer .on ("auto-save",        (event, value)    => this .autoSave = value);
      electron .ipcRenderer .on ("export-as",        (event, filePath) => this .exportAs (filePath));
      electron .ipcRenderer .on ("scene-properties", ()                => require ("../Editors/SceneProperties") .open ());
      electron .ipcRenderer .on ("close",            ()                => this .close ());

      $(window) .on ("beforeunload", () => this .close ());

      // Edit Menu

      electron .ipcRenderer .on ("undo", () => this .undo ());
      electron .ipcRenderer .on ("redo", () => this .redo ());

      $(window)
         .on ("cut",   () => this .cut ())
         .on ("copy",  () => this .copy ())
         .on ("paste", () => this .paste ());

      electron .ipcRenderer .on ("delete", () => this .delete ());

      // View Menu

      electron .ipcRenderer .on ("toggle-sidebar",                 (event, value) => this .toggleSidebar (value));
      electron .ipcRenderer .on ("toggle-footer",                  (event, value) => this .toggleFooter (value));
      electron .ipcRenderer .on ("primitive-quality",              (event, value) => this .setPrimitiveQuality (value, true));
      electron .ipcRenderer .on ("texture-quality",                (event, value) => this .setTextureQuality (value, true));
      electron .ipcRenderer .on ("text-compression",               (event, value) => this .setTextCompression (value, true));
      electron .ipcRenderer .on ("color-space",                    (event, value) => this .setColorSpace (value, true));
      electron .ipcRenderer .on ("tone-mapping",                   (event, value) => this .setToneMapping (value, true));
      electron .ipcRenderer .on ("order-independent-transparency", (event, value) => this .setOrderIndependentTransparency (value, true));
      electron .ipcRenderer .on ("logarithmic-depth-buffer",       (event, value) => this .setLogarithmicDepthBuffer (value, true));
      electron .ipcRenderer .on ("display-rubberband",             (event, value) => this .setDisplayRubberband (value, true));
      electron .ipcRenderer .on ("display-timings",                (event, value) => this .setDisplayTimings (value));
      electron .ipcRenderer .on ("show-library",                   ()             => this .showLibrary ());

      // Layout Menu

      electron .ipcRenderer .on ("browser-frame", () => this .browserFrame .open ());
      electron .ipcRenderer .on ("grid-tool", (event, typeName, visible) => this .activateGridTool (typeName, visible, true));
      electron .ipcRenderer .on ("grid-options", () => this .showGridOptions ());

      electron .ipcRenderer .on ("activate-snap-target",                 (event, visible) => this .activateSnapTarget (visible));
      electron .ipcRenderer .on ("activate-snap-source",                 (event, visible) => this .activateSnapSource (visible));
      electron .ipcRenderer .on ("center-snap-target-in-selection",      () => this .centerSnapTargetInSelection ());
      electron .ipcRenderer .on ("move-selection-to-snap-target",        () => this .moveSelectionToSnapTarget ());
      electron .ipcRenderer .on ("move-selection-center-to-snap-target", () => this .moveSelectionCenterToSnapTarget ());

      // Browser Size

      this .fullname     = await electron .ipcRenderer .invoke ("fullname");
      this .browserFrame = require ("../Editors/BrowserFrame");

      // Change undo menu items.

      UndoManager .shared .addInterest (this, () => this .undoManager ());

      // Override replaceWorld and loadURL.

      this .#replaceWorld = this .browser .replaceWorld;

      this .browser .loadURL      = () => Promise .resolve ();
      this .browser .replaceWorld = () => Promise .resolve ();

      // Connect browser options.

      const browserOptions = [
         "PrimitiveQuality",
         "TextureQuality",
         "TextCompression",
         "ColorSpace",
         "ToneMapping",
         "OrderIndependentTransparency",
         "LogarithmicDepthBuffer",
         "Mute",
         "Rubberband",
         "Timings",
      ];

      for (const option of browserOptions)
         this .browser .getBrowserOptions () .getField (option) .addInterest (`set_${option}`, this);

      this .browser .endUpdate (); // Must be done before AutoUpdate is set to true.
      this .browser .setBrowserOption ("AlwaysUpdateGeometries", true);
      this .browser .setBrowserOption ("AutoUpdate",             true);

      // Connect browser events.

      this .browser .getRenderingProperties () ._SoundDestinations .addInterest ("toggleMuteButton", this);
      this .browser ._activeLayer .addInterest ("toggleGrids", this);

      // Connect for Snap Target and Snap Source.

      $(this .browser .element)
         .on ("keydown",   event => this .onnudge (event))
         .on ("mousedown", event => this .onmousedown (event))
         .on ("mouseup",   event => this .onsnaptool (event))
         .on ("mouseup",   event => this .onselect (event));

      $("#browser-frame")
         .on ("contextmenu", event => this .showContextMenu (event));

      electron .ipcRenderer .on ("document", (event, key, ... args) => this [key] (... args));

      // Load components.

      await this .browser .loadComponents (this .browser .getProfile ("Full"),
                                           this .browser .getComponent ("X_ITE"));

      // Add nodes to Sunrize component.

      const Sunrize = new X3D .ComponentInfo ("Sunrize", 1, "Sunrize Component", Package .homepage);

      this .browser .addSupportedComponent (Sunrize);
      this .browser .addConcreteNode (require ("../Components/Sunrize/SunrizeToolMaterial"));

      // Modify nodes.

      this .browser .updateConcreteNode (require ("../Components/Grouping/StaticGroup"));
      this .browser .updateConcreteNode (require ("../Components/Grouping/Switch"));
      this .browser .updateConcreteNode (require ("../Components/Navigation/Collision"));
      this .browser .updateConcreteNode (require ("../Components/Navigation/LOD"));

      require ("../Components");

      // Info

      console .info (`Welcome to ${Package .productName} v${Package .version}.`);

      CheckReleases .run (this .footer .console);

      // Restore

      await this .restoreFile ();

      if (!this .isInitialScene)
         $("html") .removeClass ("readonly");
   }

   configure ()
   {
      this .config .file .setDefaultValues ({
         commonMetaData: true,
         inferProfileAndComponents: true,
         sidebar: true,
         footer: true,
         primitiveQuality: "MEDIUM",
         textureQuality: "MEDIUM",
         textCompression: "CHAR_SPACING",
         colorSpace: "LINEAR_WHEN_PHYSICAL_MATERIAL",
         toneMapping: "NONE",
         orderIndependentTransparency: false,
         logarithmicDepthBuffer: false,
         rubberband: true,
         timings: false,
         mute: false,
      });

      this .fileSaveFileTypeWarning = false;

      // Configure browser options.

      this .setTextureQuality               (this .config .file .textureQuality);
      this .setPrimitiveQuality             (this .config .file .primitiveQuality);
      this .setTextureQuality               (this .config .file .textureQuality);
      this .setTextCompression              (this .config .file .textCompression);
      this .setColorSpace                   (this .config .file .colorSpace);
      this .setToneMapping                  (this .config .file .toneMapping);
      this .setOrderIndependentTransparency (this .config .file .orderIndependentTransparency);
      this .setLogarithmicDepthBuffer       (this .config .file .logarithmicDepthBuffer);
      this .setDisplayRubberband            (this .config .file .rubberband);
      this .setDisplayTimings               (this .config .file .timings);
      this .setMute                         (this .config .file .mute);

      // Configure grids.

      this .#grids .forEach (grid => grid .dispose ());

      this .#grids      .clear ();
      this .#gridFields .clear ();

      // Remove Snap Target and Snap Source.

      this .#snapTarget ?.dispose ();
      this .#snapSource ?.dispose ();

      this .#snapTarget = null;
      this .#snapSource = null;

      // Run activate.

      this .activate (true);
   }

   #wasLive;

   /**
    * Run actions when tab is activated/selected.
    */
   activate (active)
   {
      if (active)
      {
         this .updateMenu ();

         electron .ipcRenderer .sendToHost ("focus");
         electron .ipcRenderer .sendToHost ("sidebar", this .config .file .sidebar);
         electron .ipcRenderer .sendToHost ("footer", this .config .file .footer);

         // Live Handling

         if (this .#wasLive)
            this .browser .beginUpdate ();

         this .browser .setBrowserOption ("AutoUpdate", true);

         this .#wasLive = undefined;
      }
      else
      {
         // Live Handling

         this .#wasLive ??= this .browser .isLive ();

         this .browser .setBrowserOption ("AutoUpdate", false);
         this .browser .endUpdate ();
      }
   }

   updateMenu ()
   {
      const menu = { };

      this .updateEditMenu (menu);
      this .updateUndoMenus (menu);
      this .updateViewMenus (menu);
      this .updateGridMenus (menu);
      this .updateSnapToolMenus (menu);

      electron .ipcRenderer .send ("update-menu", menu);
   }

   // Active (Focused) Element

   activeElement = null;

   onfocus ()
   {
      this .activeElement = document .activeElement ? $(document .activeElement) : null;

      if (this .activeElementIsInputOrOutput ())
      {
         this .activeElement
            .off ("contextmenu.Document")
            .on ("contextmenu.Document", () => this .showEditContextMenu ());
      }

      electron .ipcRenderer .send ("update-menu", this .updateEditMenu ({ }));
   }

   async showEditContextMenu ()
   {
      await $.sleep ();

      if (this .activeElementIsMonacoEditor ())
         return;

      const enabled = this .activateElementIsWritable ();

      const menu = [
         { role: "undo", accelerator: "CmdOrCtrl+Z", enabled },
         { role: "redo", accelerator: "Shift+CmdOrCtrl+Z", enabled },
         { type: "separator" },
         { role: "cut", accelerator: "CmdOrCtrl+X", enabled },
         { role: "copy", accelerator: "CmdOrCtrl+C" },
         { role: "paste", accelerator: "CmdOrCtrl+P", enabled },
         { type: "separator" },
         ... enabled
            ? [{ role: "selectAll", accelerator: "CmdOrCtrl+A", enabled }]
            : [{ label: _("Select All"), accelerator: "CmdOrCtrl+A", args: ["selectAllTextInActiveElement"]}],
      ];

      electron .ipcRenderer .send ("context-menu", "document", menu);
   }

   updateEditMenu (menu)
   {
      return Object .assign (menu,
      {
         defaultEditMenu: this .activeElementIsInputOrOutput (),
         writableElement: this .activateElementIsWritable (),
         monacoEditor: this .activeElementIsMonacoEditor (),
      });
   }

   activeElementIsInputOrOutput ()
   {
      // console .log (this .activeElement ?.prop ("nodeName"))

      if (!this .activeElement)
         return false;

      const activeElement = this .activeElement;

      if (activeElement .is ("input:is(:not([type]),[type=text],[type=number],[type=url])"))
         return true;

      if (activeElement .is ("textarea"))
         return true;

      if (activeElement .is (".input, .output"))
         return true;

      return false;
   }

   activateElementIsWritable ()
   {
      return !! this .activeElement ?.is (":is(input, textarea):not([readonly]), .input");
   }

   activeElementIsMonacoEditor ()
   {
      if (!this .activeElement)
         return false;

      if (this .activeElement .attr ("role") !== "textbox")
         return false;

      if (!this .activeElement .closest (".monaco-editor") .length)
         return false;

      if (this .activeElement .closest (".ibwrapper") .length)
         return false;

      return true;
   }

   selectAllTextInActiveElement ()
   {
      const range = document .createRange ();

      range .selectNode (this .activeElement .get (0));

      window .getSelection () .removeAllRanges ();
      window .getSelection () .addRange (range);
   }

   // Menu Accelerators Fix for Windows.

   onkeydown (event)
   {
      switch (event .key)
      {
         case "a":
         {
            if (this .activeElementIsInputOrOutput ())
               break;

            if (event .ctrlKey)
            {
               this .sidebar .outlineEditor .selectAll ();
               return false;
            }

            break;
         }
      }
   }

   static NUDGE_STEP = 0.001; // in meters
   static NUDGE_FACTOR = 10;

   onnudge (event)
   {
      if (!this .secondaryToolbar .arrowButton .hasClass ("active"))
         return;

      const nudge = Document .NUDGE_STEP * (event .shiftKey ? Document .NUDGE_FACTOR : 1);

      switch (event .key)
      {
         case "ArrowUp":
         {
            event .preventDefault ();
            event .stopPropagation ();

            if (event .altKey)
					this .nudgeSelection (new X3D .Vector3 (0, 0, -nudge));
            else
               this .nudgeSelection (new X3D .Vector3 (0, nudge, 0));

            break;
         }
         case "ArrowDown":
         {
            event .preventDefault ();
            event .stopPropagation ();

            if (event .altKey)
               this .nudgeSelection (new X3D .Vector3 (0, 0, nudge));
            else
               this .nudgeSelection (new X3D .Vector3 (0, -nudge, 0));

            break;
         }
         case "ArrowLeft":
         {
            event .preventDefault ();
            event .stopPropagation ();

            this .nudgeSelection (new X3D .Vector3 (-nudge, 0, 0));
            break;
         }
         case "ArrowRight":
         {
            event .preventDefault ();
            event .stopPropagation ();

            this .nudgeSelection (new X3D .Vector3 (nudge, 0, 0));
            break;
         }
      }
   }

   nudgeSelection (nudge)
   {
      const
         selection     = require ("./Selection"),
         outlineEditor = this .sidebar .outlineEditor,
         node          = selection .nodes .at (-1);

      if (!node)
         return;

      let field;

      const type = node .getType ();

      for (let t = type .length - 1; t >= 0; -- t)
      {
         switch (type [t])
         {
            case X3D .X3DConstants .X3DEnvironmentalSensorNode:
               field = node ._center;
               break;
            case X3D .X3DConstants .ListenerPointSource:
            case X3D .X3DConstants .OrthoViewpoint:
            case X3D .X3DConstants .Viewpoint:
               field = node ._position;
               break;
            case X3D .X3DConstants .Sound:
            case X3D .X3DConstants .SpatialSound:
            case X3D .X3DConstants .X3DLightNode:
               field = node ._location;
               break;
            case X3D .X3DConstants .X3DNBodyCollidableNode:
            case X3D .X3DConstants .X3DTransformNode:
               field = node ._translation;
               break;
            default:
               continue;
         }

         break;
      }

      if (!field)
         return;

      try
      {
         nudge .add (field .getValue ());

         outlineEditor .beginUndoSetFieldValue (node, field);

         Editor .setFieldValue (node .getExecutionContext (), node, field, nudge);
      }
      catch
      {
         electron .shell .beep ();
      }
      finally
      {
         outlineEditor .endUndoSetFieldValue (node, field);
      }
   }

   /*
    * File Menu
    */

   async restoreFile ()
   {
      if (this .fileId)
      {
         const contents = this .config .global .addNameSpace ("unsaved.") [this .fileId];

         if (contents)
         {
            await this .loadURL (encodeURI (`data:model/x3d+xml,${contents}`));
         }
         else
         {
            await this .loadURL (encodeURI (/* xml */ `data:model/x3d+xml,
<X3D profile='Interchange'>
   <Scene>
      <Viewpoint
         description='Initial View'
         position='2.869677 3.854335 8.769781'
         orientation='-0.7765887 0.6177187 0.1238285 0.5052317'/>
   </Scene>
</X3D>`));

            this .activateGridTool ("GridTool", true, false);
         }
      }
      else
      {
         const
            location = new URL (window .location),
            fileURL  = location .searchParams .get ("url") || "";

         await this .loadURL (fileURL);
      }
   }

   /**
    *
    * @param {string} fileURL
    * @returns {Promise<void>} Promise
    */
   async loadURL (fileURL)
   {
      try
      {
         const scene = fileURL
            ? await this .browser .createX3DFromURL (new X3D .MFString (fileURL))
            : null;

         await this .#replaceWorld .call (this .browser, scene);

         this .browser .currentScene .setSpecificationVersion (X3D .LATEST_VERSION);

         electron .ipcRenderer .sendToHost ("scene-encoding", scene .encoding);
      }
      catch
      {
         // console .error (error);
      }
   }

   /**
    *
    * @param {boolean} force force save
    */
   saveFile ()
   {
      this .footer .scriptEditor ?.apply ();

      const scene = this .browser .currentScene;

      // Infer profile and components.

      if (this .config .file .inferProfileAndComponents ?? true)
         Editor .inferProfileAndComponents (scene, new UndoManager ());

      // Add common meta data.

      if (this .config .file .commonMetaData ?? true)
      {
         const generator = scene .getMetaData ("generator") ?.filter (value => !value .startsWith (Package .productName)) ?? [ ];

         generator .unshift (`${Package .productName} V${Package .version}, ${Package .homepage}`);

         if (!scene .getMetaData ("creator") ?.some (value => value .includes (this .fullname)))
            scene .addMetaData ("creator", this .fullname);

         if (!scene .getMetaData ("created"))
            scene .setMetaData ("created", new Date () .toUTCString ());

         scene .setMetaData ("modified", new Date () .toUTCString ());
         scene .setMetaData ("generator", generator);
      }

      // Save source code.

      if (this .filePath)
      {
         if (!path .extname (this .filePath) .match (/\.(?:x3dz?|x3dvz?|x3djz?|html)$/i))
         {
            if (!this .fileSaveFileTypeWarning)
               console .warn (`Couldn't save '${this .filePath}'. File type is not supported.`);

            this .fileSaveFileTypeWarning = true;
            return;
         }

         $.try (() => fs .writeFileSync (this .filePath, Editor .getContents (scene, path .extname (this .filePath))), true);
      }
      else
      {
         const id = this .fileId;

         if (!id)
         {
            if (!this .fileSaveFileTypeWarning)
               console .warn (`Couldn't save '${this .browser .getWorldURL ()}'. The file is a remote file.`);

            this .fileSaveFileTypeWarning = true;
            return;
         }

         this .config .global .addNameSpace ("unsaved.") [id] = Editor .getContents (scene);
      }

      UndoManager .shared .saveNeeded = false;

      electron .ipcRenderer .sendToHost ("saved", true);
   }

   /**
    *
    * @param {string} filePath
    */
   saveFileAs (filePath)
   {
      const
         scene       = this .browser .currentScene,
         oldWorldURL = scene .worldURL;

      this .filePath = filePath;

      Editor .rewriteURLs (scene, scene, oldWorldURL, scene .worldURL);

      this .saveFile ();
   }

   /**
    *
    * @param {string} filePath
    */
   saveCopyAs (filePath)
   {
      const
         scene       = this .browser .currentScene,
         oldFilePath = this .filePath,
         oldWorldURL = scene .worldURL,
         undoManager = new UndoManager ();

      this .filePath = filePath;

      const newWorldURL = scene .worldURL;

      Editor .rewriteURLs (scene, scene, oldWorldURL, newWorldURL, undoManager);

      this .saveFile ();

      undoManager .undo ();

      this .filePath = oldFilePath;
   }

   get autoSave ()
   {
      return this .config .global .autoSave;
   }

   set autoSave (value)
   {
      this .config .global .autoSave = value;

      this .requestAutoSave ();
   }

   #saveTimeoutId = undefined;

   requestAutoSave ()
   {
      if (!this .autoSave)
         return;

      clearTimeout (this .#saveTimeoutId);

      this .#saveTimeoutId = setTimeout (() => this .saveFile (), 1000);
   }

   exportAs (filePath)
   {
      this .saveCopyAs (filePath);
   }

   close ()
   {
      this .footer .scriptEditor ?.apply ();

      if (UndoManager .shared .saveNeeded)
         this .saveFile ();

      electron .ipcRenderer .sendToHost ("closed");
   }

   /*
    * Edit Menu
    */

   undo ()
   {
      UndoManager .shared .undo ();
   }

   redo ()
   {
      UndoManager .shared .redo ();
   }

   undoManager ()
   {
      this .updateMenu ();

      if (UndoManager .shared .saveNeeded)
         this .requestAutoSave ();

      electron .ipcRenderer .sendToHost ("saved", !UndoManager .shared .saveNeeded);
   }

   updateUndoMenus (menu)
   {
      Object .assign (menu,
      {
         undoLabel: UndoManager .shared .undoLabel,
         redoLabel: UndoManager .shared .redoLabel,
      });
   }

   cut ()
   {
      if (this .activeElementIsInputOrOutput ())
         return;

      if (this .activeElementIsMonacoEditor ())
         return;

      this .sidebar .outlineEditor .cutNodes ();
      return false;
   }

   copy ()
   {
      if (this .activeElementIsInputOrOutput ())
         return;

      if (this .activeElementIsMonacoEditor ())
         return;

      this .sidebar .outlineEditor .copyNodes ();
      return false;
   }

   paste ()
   {
      if (this .activeElementIsInputOrOutput ())
         return;

      if (this .activeElementIsMonacoEditor ())
         return;

      this .sidebar .outlineEditor .pasteNodes ();
      return false;
   }

   delete ()
   {
      this .sidebar .outlineEditor .deleteNodes ();
   }

   /*
    * View Menu
    */

   toggleSidebar ()
   {
      if (this .verticalSplitter .position < 1)
         this .verticalSplitter .toggle ("maximize");
      else
         this .verticalSplitter .toggle ("restore");
   }

   verticalSplitterPosition ()
   {
      const sidebar = this .verticalSplitter .position < 1;

      if (this .config .file .sidebar === sidebar)
         return;

      this .config .file .sidebar = sidebar;

      electron .ipcRenderer .sendToHost ("sidebar", sidebar);

      this .updateMenu ();
   }

   toggleFooter ()
   {
      if (this .horizontalSplitter .position < 1)
         this .horizontalSplitter .toggle ("maximize");
      else
         this .horizontalSplitter .toggle ("restore");
   }

   horizontalSplitterPosition ()
   {
      const
         footer    = this .horizontalSplitter .position < 1,
         maximized = this .horizontalSplitter .position === 0;

      if (maximized)
      {
         this .footer .footer .addClass ("maximized");
         this .footer .maximizeButton .addClass ("active");
      }
      else
      {
         this .footer .footer .removeClass ("maximized");
         this .footer .maximizeButton .removeClass ("active");
      }

      if (this .config .file .footer === footer)
         return;

      this .config .file .footer = footer;

      electron .ipcRenderer .sendToHost ("footer", footer);

      this .updateMenu ();
   }

   toggleFooterMaximize ()
   {
      const maximized = this .horizontalSplitter .position === 0;

      if (maximized)
         this .horizontalSplitter .toggle ("restore");
      else
         this .horizontalSplitter .toggle ("minimize");
   }

   toggleMaximizeView ()
   {
      if (this .config .file .sidebar || this .config .file .footer)
      {
         this .verticalSplitter   .toggle ("maximize");
         this .horizontalSplitter .toggle ("maximize");
      }
      else
      {
         this .verticalSplitter   .toggle ("restore");
         this .horizontalSplitter .toggle ("restore");
      }
   }

   updateBrowserSize ()
   {
      const
         frame  = $("#browser-frame"),
         width  = Math .round (frame .innerWidth ()),
         height = Math .round (frame .innerHeight ());

      $("#browser-size") .text (`${width} × ${height}`);
   }

   startBrowserSize ()
   {
      $("#browser-size") .addClass ("visible");
   }

   endBrowserSize ()
   {
      $("#browser-size") .removeClass ("visible");
   }

   /**
    *
    * @param {string} value
    */
   setPrimitiveQuality (value, notification)
   {
      this .browser .setBrowserOption ("PrimitiveQuality", value);

      if (notification)
         this .browser .setDescription (`Primitive Quality: ${value .toLowerCase ()}`);
   }

   set_PrimitiveQuality ()
   {
      this .config .file .primitiveQuality = this .browser .getBrowserOption ("PrimitiveQuality");

      this .updateMenu ();
   }

   /**
    *
    * @param {string} value
    */
   setTextureQuality (value, notification)
   {
      this .browser .setBrowserOption ("TextureQuality", value);

      if (notification)
         this .browser .setDescription (`Texture Quality: ${value .toLowerCase ()}`);
   }

   set_TextureQuality ()
   {
      this .config .file .textureQuality = this .browser .getBrowserOption ("TextureQuality");

      this .updateMenu ();
   }

   /**
    *
    * @param {string} value
    */
   setTextCompression (value, notification)
   {
      this .browser .setBrowserOption ("TextCompression", value);

      if (notification)
         this .browser .setDescription (`Text Compression: ${value}`);
   }

   set_TextCompression ()
   {
      this .config .file .textCompression = this .browser .getBrowserOption ("TextCompression");

      this .updateMenu ();
   }

   /**
    *
    * @param {string} value
    */
   setColorSpace (value, notification)
   {
      this .browser .setBrowserOption ("ColorSpace", value);

      if (notification)
         this .browser .setDescription (`Color Space: ${value}`);
   }

   set_ColorSpace ()
   {
      this .config .file .colorSpace = this .browser .getBrowserOption ("ColorSpace");

      this .updateMenu ();
   }

   /**
    *
    * @param {string} value
    */
   setToneMapping (value, notification)
   {
      this .browser .setBrowserOption ("ToneMapping", value);

      if (notification)
         this .browser .setDescription (`Tone Mapping: ${value}`);
   }

   set_ToneMapping ()
   {
      this .config .file .toneMapping = this .browser .getBrowserOption ("ToneMapping");

      this .updateMenu ();
   }

   /**
    *
    * @param {boolean} value
    */
   setOrderIndependentTransparency (value, notification)
   {
      this .browser .setBrowserOption ("OrderIndependentTransparency", value);

      if (notification)
         this .browser .setDescription (`OrderIndependentTransparency: ${value ? "on" : "off"}`);
   }

   set_OrderIndependentTransparency ()
   {
      this .config .file .orderIndependentTransparency = this .browser .getBrowserOption ("OrderIndependentTransparency");

      this .updateMenu ();
   }

   /**
    *
    * @param {boolean} value
    */
   setLogarithmicDepthBuffer (value, notification)
   {
      this .browser .setBrowserOption ("LogarithmicDepthBuffer", value);

      if (notification)
         this .browser .setDescription (`LogarithmicDepthBuffer: ${value ? "on" : "off"}`);
   }

   set_LogarithmicDepthBuffer ()
   {
      this .config .file .logarithmicDepthBuffer = this .browser .getBrowserOption ("LogarithmicDepthBuffer");

      this .updateMenu ();
   }

   /**
    *
    * @param {boolean} value
    */
   setDisplayRubberband (value, notification)
   {
      this .browser .setBrowserOption ("Rubberband", value);

      if (notification)
         this .browser .setDescription (`Rubberband: ${value ? "on" : "off"}`);
   }

   set_Rubberband ()
   {
      this .config .file .rubberband = this .browser .getBrowserOption ("Rubberband");

      this .updateMenu ();
   }

   /**
    *
    * @param {boolean} value
    */
   setDisplayTimings (value)
   {
      this .browser .setBrowserOption ("Timings", value);
   }

   set_Timings ()
   {
      this .config .file .timings = this .browser .getBrowserOption ("Timings");

      this .updateMenu ();
   }

   showLibrary ()
   {
      require ("../Editors/Library") .open (this .browser .currentScene);
   }

   updateViewMenus (menu)
   {
      Object .assign (menu,
      {
         sidebar: this .config .file .sidebar,
         footer: this .config .file .footer,
         primitiveQuality: this .config .file .primitiveQuality,
         textureQuality: this .config .file .textureQuality,
         textCompression: this .config .file .textCompression,
         colorSpace: this .config .file .colorSpace,
         toneMapping: this .config .file .toneMapping,
         orderIndependentTransparency: this .config .file .orderIndependentTransparency,
         logarithmicDepthBuffer: this .config .file .logarithmicDepthBuffer,
         mute: this .config .file .mute,
         rubberband: this .config .file .rubberband,
         timings: this .config .file .timings,
      });
   }

   /*
    * Layout Menu
    */

   static #Grids = [
      "GridTool",
      "AngleGridTool",
      "AxonometricGridTool",
   ];

   #grids      = new Map ();
   #gridFields = new Map ();

   toggleGrids ()
   {
      const configNode = Editor .getLayerConfigNode (this .browser);

      for (const typeName of Document .#Grids)
      {
         const [visible = false] = configNode ?.getMetaData (`Sunrize/${typeName}/visible`) ?? [ ];

         if (!this .#grids .has (typeName) && !visible)
            continue;

         this .activateGridTool (typeName, visible, false);
      }
   }

   async activateGridTool (typeName, visible, undo = true)
   {
      const
         Tool = require (`../Tools/Grids/${typeName}`),
         grid = this .#grids .get (typeName) ?? new Tool (this .browser .currentScene),
         tool = await grid .getToolInstance ();

      grid ._visible .addInterest ("updateMenu", this);
      tool .getValue () .getField ("isActive") .addInterest ("handleUndoForGrid", this, typeName);

      UndoManager .shared .beginUndo (_("Change Visibility of %s"), typeName);

      if (visible)
      {
         for (const [, grid] of this .#grids)
         {
            if (undo)
               Editor .setFieldValue (this .browser .currentScene, grid .tool .getValue (), grid ._visible, false);
            else
               grid ._visible = false;
         }
      }

      this .#grids .set (typeName, grid);

      if (undo)
         Editor .setFieldValue (this .browser .currentScene, grid .tool .getValue (), grid ._visible, visible);
      else
         grid ._visible = visible;

      UndoManager .shared .endUndo ();
   }

   async handleUndoForGrid (typeName)
   {
      const
         grid = this .#grids .get (typeName),
         tool = await grid .getToolInstance ();

      if (tool .isActive)
      {
         this .#gridFields .set (typeName, new Map ([... tool .getValue () .getFields ()]
            .filter (field => field .isInitializable ())
            .map (field => [field .getName (), field .copy ()])));
      }
      else
      {
         const
            executionContext = tool .getValue () .getExecutionContext (),
            initialValues    = this .#gridFields .get (typeName);

         UndoManager .shared .beginUndo (_("Change Properties of %s"), typeName);

         for (const field of tool .getValue () .getFields ())
         {
            if (!field .isInitializable ())
               continue;

            const initialValue = initialValues .get (field .getName ());

            if (field .equals (initialValue))
               continue;

            const value = field .copy ();

            field .assign (initialValue);

            Editor .setFieldValue (executionContext, tool .getValue (), field, value);
         }

         UndoManager .shared .endUndo ();
      }
   }

   updateGridMenus (menu)
   {
      Document .#Grids .forEach (typeName => menu [typeName] = false);

      this .#grids .forEach ((grid, typeName) => menu [typeName] = grid ._visible .getValue ());
   }

   async showGridOptions ()
   {
      for (const grid of this .#grids .values ())
      {
         if (!grid ._visible .getValue ())
            continue;

         const tool = await grid .getToolInstance ();

         this .secondaryToolbar .togglePanel (true);
         this .secondaryToolbar .panel .setNode (tool .getValue ());
      }
   }

   #select     = false;
   #pointer    = new X3D .Vector2 ();
   #snapTarget = null;
   #snapSource = null;

   async onmousedown (event)
   {
      this .#select = false;

      if (!this .secondaryToolbar .arrowButton .hasClass ("active"))
         return;

      switch (event .button)
      {
         case 0:
         {
            if (event .shiftKey && (event .ctrlKey || event .metaKey))
               return;

            this .#pointer .assign (this .browser .getPointerFromEvent (event));

            if (this .browser .touch (X3D .PointingType .TOUCH, ... this .#pointer))
            {
               if (this .browser .getHit () .sensors .size)
                  return;

               this .#select = true;
            }
            else
            {
               this .#select = true;
            }

            break;
         }
         case 2:
         {
            switch (ActionKeys .value)
            {
               case ActionKeys .Shift:
               {
                  if (this .#snapTarget ?._visible .getValue ())
                     break;

                  this .activateSnapTarget (true);

                  await this .#snapTarget .getToolInstance ();

                  this .#snapTarget .onmousedown (event, true);
                  break;
               }
               case ActionKeys .Shift | ActionKeys .Option:
               {
                  if (this .#snapSource ?._visible .getValue ())
                     break;

                  this .activateSnapSource (true);

                  await this .#snapSource .getToolInstance ();

                  this .#snapSource .onmousedown (event, true);
                  break;
               }
            }

            break;
         }
      }

   }

   async onsnaptool (event)
   {
      if (event .button !== 2)
         return;

      await this .#snapSource ?.getToolInstance ();
      await this .#snapTarget ?.getToolInstance ();

      this .#snapSource ?.onmouseup (event);
      this .#snapTarget ?.onmouseup (event);
   }

   onselect (event)
   {
      if (!this .secondaryToolbar .arrowButton .hasClass ("active"))
         return;

      if (event .button !== 0)
         return;

      if (!this .#select)
         return;

      const pointer = this .browser .getPointerFromEvent (event);

      if (this .#pointer .distance (pointer) > this .browser .getRenderingProperty ("ContentScale"))
         return;

      // Select or deselect.

      const outlineEditor = this .sidebar .outlineEditor;

      if (!this .browser .touch (X3D .PointingType .TOUCH, ... pointer))
      {
         outlineEditor .deselectAll ();
         return;
      }

      // Select.

      const
         hit        = this .browser .getHit (),
         parentNode = hit .parentNode,
         tool       = parentNode .getExecutionContext () .getOuterNode () ?.getTool () ?.valueOf (),
         parent     = tool ?? parentNode .getExecutionContext () .getOuterNode () ?? parentNode,
         node       = parent .isPrivate () ? hit .shapeNode : parent;

      outlineEditor .expandTo (node, { expandObject: true, expandInlineNodes: true });

      let elements = outlineEditor .sceneGraph .find (`.node[node-id=${node .getId ()}]`);

      if (!elements .length)
      {
         outlineEditor .deselectAll ();
         return;
      }

      if (!outlineEditor .isEditable (elements))
      {
         while (!outlineEditor .isEditable (elements))
            elements = elements .parent () .closest (".node, .scene", outlineEditor .sceneGraph);
      }

      elements = Array .from (elements);

      for (const [i, element] of elements .entries ())
         outlineEditor .selectNodeElement ($(element), { add: event .shiftKey || i > 0 });

      // Scroll element into view.

      elements [0] ?.scrollIntoView ({ block: "center", inline: "start", behavior: "smooth", container: "nearest" });
   }

   activateSnapTarget (visible)
   {
      const SnapTarget = require ("../Tools/SnapTool/SnapTarget");

      this .#snapTarget ??= new SnapTarget (this .browser .currentScene);

      this .#snapTarget ._visible .addInterest ("updateMenu", this);

      this .#snapTarget ._visible = visible;
   }

   activateSnapSource (visible)
   {
      const SnapSource = require ("../Tools/SnapTool/SnapSource");

      this .#snapSource ??= new SnapSource (this .browser .currentScene);

      this .#snapSource ._visible .addInterest ("updateMenu", this);

      this .#snapSource ._visible = visible;
   }

   async centerSnapTargetInSelection ()
   {
      this .activateSnapTarget (true);

      const
         selection        = require ("./Selection"),
         target           = await this .#snapTarget .getToolInstance (),
         executionContext = this .browser .currentScene,
         layerNode        = this .browser .getActiveLayer (),
         nodes            = selection .nodes,
         [values, bbox]   = Editor .getModelMatricesAndBBoxes (layerNode, nodes);

      if (!values .size)
         return;

      UndoManager .shared .beginUndo (_("Center SnapTarget in Selection"));

      Editor .setFieldValue (executionContext, target .getValue (), target .position, bbox .center);

      UndoManager .shared .endUndo ();
   }

   async moveSelectionToSnapTarget ()
   {
      const
         selection        = require ("./Selection"),
         target           = await this .#snapTarget .getToolInstance (),
         source           = this .#snapSource ?._visible .getValue () ? await this .#snapSource .getToolInstance () : null,
         executionContext = this .browser .currentScene,
         layerNode        = this .browser .getActiveLayer (),
         nodes            = selection .nodes,
         targetPosition   = target .position .getValue (),
         targetNormal     = target .normal .getValue (),
         sourcePosition   = this .#snapSource ?._visible .getValue () ? source ?.position .getValue () : undefined,
         sourceNormal     = this .#snapSource ?._visible .getValue () ? source ?.normal   .getValue () : undefined;

      UndoManager .shared .beginUndo (_("Move Selection to SnapTarget"));

      Editor .moveNodesToTarget (executionContext, layerNode, nodes, targetPosition, targetNormal, sourcePosition, sourceNormal, false);

      if (this .#snapSource ?._visible .getValue ())
      {
         Editor .setFieldValue (executionContext, source .getValue (), source .position, target .position);
         Editor .setFieldValue (executionContext, source .getValue (), source .normal,   target .normal .negate ());
      }

      UndoManager .shared .endUndo ();
   }

   async moveSelectionCenterToSnapTarget ()
   {
      const
         selection        = require ("./Selection"),
         target           = await this .#snapTarget .getToolInstance (),
         source           = this .#snapSource ?._visible .getValue () ? await this .#snapSource .getToolInstance () : null,
         executionContext = this .browser .currentScene,
         layerNode        = this .browser .getActiveLayer (),
         nodes            = selection .nodes,
         targetPosition   = target .position .getValue (),
         targetNormal     = target .normal .getValue (),
         sourcePosition   = this .#snapSource ?._visible .getValue () ? source ?.position .getValue () : undefined,
         sourceNormal     = this .#snapSource ?._visible .getValue () ? source ?.normal   .getValue () : undefined;

      UndoManager .shared .beginUndo (_("Move Selection Center to SnapTarget"));

      Editor .moveNodesToTarget (executionContext, layerNode, nodes, targetPosition, targetNormal, sourcePosition, sourceNormal, true);

      if (this .#snapSource ?._visible .getValue ())
      {
         Editor .setFieldValue (executionContext, source .getValue (), source .position, target .position);
         Editor .setFieldValue (executionContext, source .getValue (), source .normal,   target .normal .negate ());
      }

      UndoManager .shared .endUndo ();
   }

   updateSnapToolMenus (menu)
   {
      menu .SnapTarget = this .#snapTarget ?._visible .getValue () ?? false;
      menu .SnapSource = this .#snapSource ?._visible .getValue () ?? false;
   }

   /**
    * Context Menu
    */

   showContextMenu (event)
   {
      if (event .shiftKey || event .ctrlKey || event .metaKey)
         return;

      const
         activeLayer = this .browser .getActiveLayer (),
         viewpoints  = activeLayer .getViewpoints () .get ();

      const menu = [
         {
            label: _("Viewpoints"),
            submenu: viewpoints .filter ((_, index) => index > 0) .map ((viewpointNode, index) => ({
               label: `${viewpointNode ._description .getValue () || viewpointNode .getDisplayName () || `VP${index + 1}}`}`,
               type: "radio",
               checked: viewpointNode ._isBound .getValue (),
               args: ["bindViewpoint", index + 1],
            }))
         },
         {
            label: _("Maximize View"),
            type: "checkbox",
            checked: !(this .config .file .sidebar || this .config .file .footer),
            args: ["toggleMaximizeView"],
         },
      ];

      electron .ipcRenderer .send ("context-menu", "document", menu);
   }

   bindViewpoint (index)
   {
      const
         activeLayer   = this .browser .getActiveLayer (),
         viewpoints    = activeLayer .getViewpoints () .get (),
         viewpointNode = viewpoints [index];

      if (!viewpointNode)
         return;

      viewpointNode ._set_bind = true;
   }

   toggleMuteButton ()
   {
      electron .ipcRenderer .sendToHost ("mute-button", this .browser .getRenderingProperty ("SoundDestinations"));
   }

   /**
    *
    * @param {boolean} value
    */
   setMute (value, notification)
   {
      this .browser .setBrowserOption ("Mute", value);

      if (notification)
         this .browser .setDescription (`Mute: ${value ? "on" : "off"}`);
   }

   set_Mute ()
   {
      this .config .file .mute = this .browser .getBrowserOption ("Mute");

      electron .ipcRenderer .sendToHost ("mute", this .browser .getBrowserOption ("Mute"));
   }
};
