"use strict";

const
   $                 = require ("jquery"),
   electron          = require ("electron"),
   path              = require ("path"),
   url               = require ("url"),
   fs                = require ("fs"),
   mime              = require ("../Bits/MimeTypes"),
   X3D               = require ("../X3D"),
   OutlineRouteGraph = require ("./OutlineRouteGraph"),
   Editor            = require ("../Undo/Editor"),
   UndoManager       = require ("../Undo/UndoManager"),
   _                 = require ("../Application/GetText");

module .exports = class OutlineEditor extends OutlineRouteGraph
{
   constructor (element)
   {
      super (element);

      element .on ("contextmenu", (event) => this .showContextMenu (event));

      electron .ipcRenderer .on ("outline-editor", (event, key, ... args) => this [key] (... args));

      this .setup ();
   }

   updateComponents ()
   {
      super .updateComponents ();

      this .matrixNodes = new Set ([
         X3D .X3DConstants .Billboard,
         X3D .X3DConstants .CADPart,
         X3D .X3DConstants .GeoLocation,
         X3D .X3DConstants .GeoTransform,
         X3D .X3DConstants .HAnimHumanoid,
         X3D .X3DConstants .HAnimJoint,
         X3D .X3DConstants .HAnimSite,
         X3D .X3DConstants .LayoutGroup,
         X3D .X3DConstants .ScreenGroup,
         X3D .X3DConstants .Transform,
         X3D .X3DConstants .X3DNBodyCollidableNode,
      ]);

      this .transformLikeNodes = new Set ([
         X3D .X3DConstants .HAnimHumanoid,
         X3D .X3DConstants .X3DTransformNode,
      ]);
   }

   showContextMenu (event)
   {
      const element = $(document .elementFromPoint (event .pageX, event .pageY))
         .closest ("li, #outline-editor", this .outlineEditor);

      if (!(this .isEditable (element) || element .is (".exported-node")))
         return;

      if (!element .is (".manually"))
         this .sceneGraph .find (".manually") .removeClass ("manually");

      if (element .is (":is(.externproto, .proto, .proto-scene, .node, .field, .imported-node, .exported-node):not(.manually)"))
         this .selectPrimaryElement (element);

      const
         executionContextElement = element .closest (".scene"),
         executionContext        = this .getNode (executionContextElement) ?? this .executionContext,
         node                    = this .getNode (element);

      if (element .is (".field"))
      {
         const
            outerNode   = executionContext .getOuterNode (),
            field       = this .getField (element),
            userDefined = node .getUserDefinedFields () .has (field .getName ());

         const
            addReferences    = [ ],
            removeReferences = [ ];

         if (outerNode instanceof X3D .X3DProtoDeclaration && node .getType () .includes (X3D .X3DConstants .X3DNode))
         {
            const
               proto      = outerNode,
               references = [ ];

            for (const protoField of proto .getUserDefinedFields ())
            {
               if (protoField .getType () !== field .getType ())
                  continue;

               if (!protoField .isReference (field .getAccessType ()))
                  continue;

               references .push (protoField);
            }

            // Make menus.

            for (const reference of references)
            {
               const menuItem = {
                  label: reference .getName (),
                  args: [proto .getId (), reference .getId (), node .getId (), field .getId ()],
               };

               if (field .getReferences () .has (reference))
               {
                  menuItem .args .unshift ("removeReference");
                  removeReferences .push (menuItem);
               }
               else
               {
                  menuItem .args .unshift ("addReference");
                  addReferences .push (menuItem);
               }
            }
         }

         var menu = [
            {
               label: _("Add Node..."),
               visible: field .getType () === X3D .X3DConstants .SFNode || field .getType () === X3D .X3DConstants .MFNode,
               args: ["openLibrary", element .attr ("id"), executionContext .getId (), node .getId (), field .getId ()],
            },
            { type: "separator" },
            {
               label: _("Paste"),
               accelerator: "CmdOrCtrl+V",
               visible: field .getType () === X3D .X3DConstants .SFNode || field .getType () === X3D .X3DConstants .MFNode,
               args: ["pasteNodes", element .attr ("id"), executionContext .getId (), node .getId (), field .getId ()],
            },
            { type: "separator" },
            {
               label: _("Add Field..."),
               visible: node .canUserDefinedFields (),
               args: ["addUserDefinedField", element .attr ("id"), executionContext .getId (), node .getId (), field .getId ()],
            },
            {
               label: _("Edit Field..."),
               visible: node .canUserDefinedFields (),
               enabled: userDefined,
               args: ["editUserDefinedField", element .attr ("id"), executionContext .getId (), node .getId (), field .getId ()],
            },
            {
               label: _("Delete Field"),
               visible: node .canUserDefinedFields (),
               enabled: userDefined,
               args: ["deleteUserDefinedField", element .attr ("id"), executionContext .getId (), node .getId (), field .getId ()],
            },
            { type: "separator" },
            {
               label: _("Add Reference to"),
               submenu: addReferences,
               visible: !! addReferences .length,
            },
            {
               label: _("Remove Reference to"),
               submenu: removeReferences,
               visible: !! removeReferences .length,
            },
            { type: "separator" },
            {
               label: _("Reset to Default Value"),
               visible: field .getAccessType () !== X3D .X3DConstants .outputOnly,
               args: ["resetToDefaultValue", element .attr ("id"), executionContext .getId (), node .getId (), field .getId ()],
            },
            {
               label: _("Trigger Event"),
               visible: field .getAccessType () !== X3D .X3DConstants .outputOnly,
               args: ["triggerEvent", element .attr ("id"), node .getId (), field .getId ()],
            },
         ];
      }

      else if (element .is (".node"))
      {
         const
            parentFieldElement = element .closest (".field, .scene", this .sceneGraph),
            parentNodeElement  = parentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
            innerNode          = $.try (() => node .getInnerNode ()) ?? node;

         if (node)
         {
            var menu = [
               {
                  label: _("Edit Node..."),
                  args: ["editNode", element .attr ("id"), executionContext .getId (), node .getId ()],
               },
               {
                  label: _("Export Node..."),
                  enabled: executionContext === this .executionContext,
                  args: ["addExportedNode", element .attr ("id"), executionContext .getId (), node .getId ()],
               },
               {
                  label: _("Add Node..."),
                  args: ["openLibrary", element .attr ("id"), executionContext .getId (), node .getId ()],
               },
               { type: "separator" },
               {
                  label: _("Cut"),
                  accelerator: "CmdOrCtrl+X",
                  args: ["cutNodes"],
               },
               {
                  label: _("Copy"),
                  accelerator: "CmdOrCtrl+C",
                  args: ["copyNodes"],
               },
               {
                  label: _("Paste"),
                  accelerator: "CmdOrCtrl+V",
                  args: ["pasteNodes", element .attr ("id"), executionContext .getId (), node .getId ()],
               },
               {
                  label: _("Delete"),
                  accelerator: "CmdOrCtrl+Backspace",
                  args: ["deleteNodes"],
               },
               {
                  label: _("Add Clone"),
                  args: ["addClone", element .attr ("id"), executionContext .getId (), node .getId ()],
               },
               {
                  label: _("Unlink Clone"),
                  enabled: node .getCloneCount () > 1,
                  args: ["unlinkClone", element .attr ("id"), executionContext .getId (), node .getId ()],
               },
               { type: "separator" },
               {
                  label: _("Add Field..."),
                  visible: node .canUserDefinedFields (),
                  args: ["addUserDefinedField", element .attr ("id"), executionContext .getId (), node .getId ()],
               },
               { type: "separator" },
            ];

            if (innerNode .getType () .includes (X3D .X3DConstants .X3DChildNode))
               this .addChildNodeMenu (menu, element, parentNodeElement, executionContext, node);

            for (const type of node .getType () .toReversed ())
            {
               switch (type)
               {
                  case X3D .X3DConstants .ElevationGrid:
                  case X3D .X3DConstants .GeoElevationGrid:
                  case X3D .X3DConstants .X3DComposedGeometryNode:
                  {
                     if (node ._normal .getValue ())
                     {
                        menu .push ({
                           label: _("Remove Normals"),
                           args: ["removeNormalsFromGeometry", element .attr ("id"), executionContext .getId (), node .getId ()],
                        });
                     }
                     else
                     {
                        menu .push ({
                           label: _("Add Normals"),
                           args: ["addNormalsToGeometry", element .attr ("id"), executionContext .getId (), node .getId ()],
                        });
                     }

                     continue;
                  }
                  case X3D .X3DConstants .X3DGeometryNode:
                  {
                     if (node .toIndexedTriangleSet)
                     {
                        menu .push (
                        {
                           label: _("Convert Node to IndexedTriangleSet"),
                           args: ["toIndexedTriangleSet", element .attr ("id"), executionContext .getId (), node .getId ()],
                        });
                     }

                     if (node .toPrimitive)
                     {
                        menu .push (
                        {
                           label: _("Convert Node to Next Lower Geometry Type"),
                           args: ["toPrimitive", element .attr ("id"), executionContext .getId (), node .getId ()],
                        });
                     }

                     if (!node .getType () .includes (X3D .X3DConstants .InlineGeometry))
                     {
                        menu .push ({
                           label: _("Convert Node to InlineGeometry..."),
                           args: ["convertNodeToInlineFile", element .attr ("id"), executionContext .getId (), node .getId (), "InlineGeometry"],
                        });
                     }

                     continue;
                  }
                  case X3D .X3DConstants .ImageTexture:
                  {
                     if (node .checkLoadState () === X3D .X3DConstants .COMPLETE_STATE)
                     {
                        menu .push ({
                           label: _("Convert Node to PixelTexture"),
                           args: ["convertImageTextureToPixelTexture", element .attr ("id"), executionContext .getId (), node .getId ()],
                        });
                     }

                     continue;
                  }
                  case X3D .X3DConstants .Inline:
                  {
                     menu .push ({
                        label: _("Open Inline Scene in New Tab"),
                        enabled: node .checkLoadState () === X3D .X3DConstants .COMPLETE_STATE,
                        args: ["openFileInNewTab", node .getInternalScene () ?.worldURL],
                     },
                     {
                        label: _("Fold Inline Back into Scene"),
                        enabled: node .checkLoadState () === X3D .X3DConstants .COMPLETE_STATE,
                        args: ["foldInlineBackIntoScene", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     continue;
                  }
                  case X3D .X3DConstants .InlineGeometry:
                  {
                     menu .push ({
                        label: _("Open InlineGeometry Scene in New Tab"),
                        enabled: node .checkLoadState () === X3D .X3DConstants .COMPLETE_STATE,
                        args: ["openFileInNewTab", node .getInternalScene () ?.worldURL],
                     },
                     {
                        label: _("Fold InlineGeometry Back into Scene"),
                        enabled: node .checkLoadState () === X3D .X3DConstants .COMPLETE_STATE && !!$.try (() => node .getInnerNode ()),
                        args: ["foldInlineGeometryBackIntoScene", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     continue;
                  }
                  case X3D .X3DConstants .PixelTexture:
                  {
                     menu .push ({
                        label: _("Update Image from File..."),
                        args: ["updatePixelTextureFromFile", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     if (node .checkLoadState () === X3D .X3DConstants .COMPLETE_STATE)
                     {
                        menu .push ({
                           label: _("Convert Node to ImageTexture"),
                           args: ["convertPixelTextureToImageTexture", element .attr ("id"), executionContext .getId (), node .getId ()],
                        });
                     }

                     continue;
                  }
                  case X3D .X3DConstants .Normal:
                  {
                     menu .push ({
                        label: _("Negate Normal Vectors"),
                        args: ["negateNormalVectors", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     continue;
                  }
                  case X3D .X3DConstants .Material:
                  {
                     menu .push ({
                        label: _("Convert Node to PhysicalMaterial"),
                        args: ["convertToPhysicalMaterial", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     continue;
                  }
                  case X3D .X3DConstants .X3DPrototypeInstance:
                  {
                     if (!$.try (() => node .getInnerNode ()))
                        continue;

                     menu .push ({
                        label: _("Unwrap Inner Node"),
                        args: ["unwrapInnerNode", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     if (node .getInnerNode () .getType () .includes (X3D .X3DConstants .X3DChildNode))
                        continue;

                     // falls through
                  }
                  case X3D .X3DConstants .X3DChildNode:
                  {
                     menu .push ({
                        label: _("Convert Node to Inline File..."),
                        args: ["convertNodeToInlineFile", element .attr ("id"), executionContext .getId (), node .getId (), "Inline"],
                     });

                     continue;
                  }
                  case X3D .X3DConstants .X3DBoundedObject:
                  {
                     menu .push ({
                        label: _("Determine Bounding Box from Scratch"),
                        args: ["determineBoundingBoxFromScratch", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     if (!node ._bboxSize .equals (new X3D .SFVec3f (-1, -1, -1)))
                     {
                        menu .push ({
                           label: _("Remove Custom Bounding Box"),
                           args: ["removeCustomBoundingBox", element .attr ("id"), executionContext .getId (), node .getId ()],
                        });
                     }

                     continue;
                  }
                  case X3D .X3DConstants .X3DTextureProjectorNode:
                  {
                     menu .push ({
                        label: _("Set Orientation..."),
                        args: ["setOrientation", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     continue;
                  }
                  case X3D .X3DConstants .X3DTransformNode:
                  {
                     menu .push ({
                        label: _("Transform to Zero"),
                        args: ["transformToZero", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     continue;
                  }
                  case X3D .X3DConstants .X3DUrlObject:
                  {
                     if (node ._url .some (fileURL => !fileURL .match (/^\s*(?:data|ecmascript|javascript|vrmlscript):/s)))
                     {
                        menu .push ({
                           label: _("Embed External Resource as Data URL"),
                           args: ["embedExternalResourceAsDataURL", element .attr ("id"), executionContext .getId (), node .getId ()],
                        });
                     }

                     if (node ._url .some (fileURL => fileURL .match (/^\s*(?:data|ecmascript|javascript|vrmlscript):/s)))
                     {
                        menu .push ({
                           label: _("Save Data URL to File..."),
                           args: ["saveDataUrlToFile", element .attr ("id"), executionContext .getId (), node .getId ()],
                        });
                     }

                     continue;
                  }
                  case X3D .X3DConstants .X3DViewpointNode:
                  {
                     menu .push ({
                        label: _("Move Viewpoint to User Position"),
                        args: ["moveViewpointToUserPosition", element .attr ("id"), executionContext .getId (), node .getId ()],
                     });

                     continue;
                  }
                  default:
                     continue;
               }
            }
         }
         else
         {
            var menu = [
               {
                  label: _("Cut"),
                  accelerator: "CmdOrCtrl+X",
                  args: ["cutNodes"],
               },
               {
                  label: _("Copy"),
                  accelerator: "CmdOrCtrl+C",
                  args: ["copyNodes"],
               },
               {
                  label: _("Delete"),
                  accelerator: "CmdOrCtrl+Backspace",
                  args: ["deleteNodes"],
               },
            ];
         }
      }

      else if (element .is (".exported-node"))
      {
         const exportedNode = this .objects .get (parseInt (element .attr ("exported-node-id")));

         var menu = [
            {
               label: _("Edit Exported Node..."),
               visible: exportedNode .getExecutionContext () === this .executionContext,
               args: ["editExportedNode", element .attr ("id")],
            },
            {
               label: _("Remove Exported Node"),
               visible: exportedNode .getExecutionContext () === this .executionContext,
               args: ["removeExportedNode", element .attr ("id")],
            },
            {
               label: _("Import Node..."),
               visible: executionContext !== this .executionContext && !element .closest (".instance-scene, .InlineGeometry.internal-scene", this .sceneGraph) .length && !element .closest (".internal-scene", this .sceneGraph) .parent () .closest (".internal-scene", this .sceneGraph) .length,
               args: ["addImportedNode", element .attr ("id")],
            },
         ];
      }

      else if (element .is (".imported-node"))
      {
         const
            parentFieldElement = element .closest (".field, .scene", this .sceneGraph),
            parentNodeElement  = parentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
            node               = this .objects .get (parseInt (element .attr ("node-id"))),
            innerNode          = $.try (() => node .getInnerNode ()) ?? node,
            importedNode       = this .objects .get (parseInt (element .attr ("imported-node-id"))),
            local              = importedNode .getExecutionContext () .getLocalScene () === this .executionContext;

         var menu = [
            {
               label: _("Edit Imported Node..."),
               visible: local,
               args: ["editImportedNode", element .attr ("id")],
            },
            {
               label: _("Remove Imported Node"),
               visible: local && !node .getCloneCount (),
               args: ["removeImportedNode", element .attr ("id")],
            },
            {
               label: _("Add Instance"),
               visible: local,
               args: ["addImportedNodeInstance", element .attr ("id")],
            },
            { type: "separator" },
            {
               label: _("Cut"),
               visible: local && element .hasClass ("instance"),
               accelerator: "CmdOrCtrl+X",
               args: ["cutNodes"],
            },
            {
               label: _("Copy"),
               visible: local && element .hasClass ("instance"),
               accelerator: "CmdOrCtrl+C",
               args: ["copyNodes"],
            },
            {
               label: _("Delete"),
               visible: local && element .hasClass ("instance"),
               accelerator: "CmdOrCtrl+Backspace",
               args: ["deleteNodes"],
            },
            { type: "separator" },
         ];

         if (local && element .hasClass ("instance") && innerNode .getType () .includes (X3D .X3DConstants .X3DChildNode))
            this .addChildNodeMenu (menu, element, parentNodeElement, executionContext, node);
      }

      else if (element .is (".externproto, .proto"))
      {
         const
            protoNode = node,
            used      = Editor .isProtoNodeUsed (executionContext, protoNode),
            available = Editor .getNextAvailableProtoNode (executionContext, protoNode);

         var menu = [
            {
               label: _("Add Prototype..."),
               args: ["addPrototype", element .attr ("id"), executionContext .getId ()],
            },
            {
               label: _("Edit Prototype..."),
               args: ["editPrototype", element .attr ("id"), executionContext .getId (), protoNode .getId ()],
            },
            {
               label: _("Delete Prototype"),
               enabled: !used || !!available,
               args: ["deletePrototype", element .attr ("id"), executionContext .getId (), protoNode .getId (), used, available ?.getId ()],
            },
            { type: "separator" },
            {
               label: _("Copy"),
               args: ["copyNodes"],
            },
            {
               label: _("Copy as Extern Prototype"),
               visible: !protoNode .isExternProto,
               enabled: executionContext instanceof X3D .X3DScene,
               args: ["copyExternPrototype"],
            },
            { type: "separator" },
            {
               label: _("Add Field..."),
               visible: !protoNode .isExternProto,
               args: ["addUserDefinedField", element .attr ("id"), executionContext .getId (), protoNode .getId ()],
            },
            { type: "separator" },
            {
               label: _("Open Extern Prototype Scene in New Tab"),
               visible: protoNode .isExternProto,
               enabled: protoNode .isExternProto && protoNode .checkLoadState () === X3D .X3DConstants .COMPLETE_STATE,
               args: ["openFileInNewTab", protoNode .getInternalScene ?.() ?.worldURL],
            },
            {
               label: _("Turn into Extern Prototype..."),
               visible: !protoNode .isExternProto,
               args: ["turnIntoExternPrototype", element .attr ("id"), executionContext .getId (), protoNode .getId ()],
            },
            {
               label: _("Turn into Prototype"),
               visible: protoNode .isExternProto,
               enabled: protoNode .isExternProto && protoNode .checkLoadState () === X3D .X3DConstants .COMPLETE_STATE,
               args: ["turnIntoPrototype", element .attr ("id"), executionContext .getId (), protoNode .getId ()],
            },
            { type: "separator" },
            {
               label: _("Add Instance"),
               enabled: !(protoNode .isExternProto && executionContext .protos .get (protoNode .getName ())),
               args: ["addInstance", element .attr ("id"), executionContext .getId (), protoNode .getId ()],
            },
         ];
      }

      else if (element .is ("#outline-editor, .proto-scene, .description.externprotos, .description.protos, .description.root-nodes, .description.empty-scene"))
      {
         var menu = [
            {
               label: _("Add Node..."),
               args: ["openLibrary", element .attr ("id"), executionContext .getId ()],
            },
            {
               label: _("Add Prototype..."),
               args: ["addPrototype", element .attr ("id"), executionContext .getId ()],
            },
            {
               label: _("Paste"),
               accelerator: "CmdOrCtrl+V",
               args: ["pasteNodes", element .attr ("id"), executionContext .getId (), undefined, undefined, true],
            },
         ];
      }
      else
      {
         return;
      }

      electron .ipcRenderer .send ("context-menu", "outline-editor", menu);
   }

   addChildNodeMenu (menu, element, parentNodeElement, executionContext, node)
   {
      menu .push ({
         label: _("Add Parent Group"),
         submenu: [
            {
               label: "CADAssembly",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "CADGeometry", "CADAssembly", "children"],
            },
            {
               label: "CADFace",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "CADGeometry", "CADFace", "shape"],
            },
            {
               label: "CADLayer",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "CADGeometry", "CADLayer", "children"],
            },
            {
               label: "CADPart",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "CADGeometry", "CADPart", "children"],
            },
            { type: "separator" },
            {
               label: "GeoLocation",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Geospatial", "GeoLocation", "children"],
            },
            {
               label: "GeoTransform",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Geospatial", "GeoTransform", "children"],
            },
            { type: "separator" },
            {
               label: "Group",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Grouping", "Group", "children"],
            },
            {
               label: "StaticGroup",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Grouping", "StaticGroup", "children"],
            },
            {
               label: "Switch",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Grouping", "Switch", "children"],
            },
            {
               label: "Transform",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Grouping", "Transform", "children"],
            },
            { type: "separator" },
            {
               label: "HAnimJoint",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "HAnim", "HAnimJoint", "children"],
            },
            {
               label: "HAnimSegment",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "HAnim", "HAnimSegment", "children"],
            },
            {
               label: "HAnimSite",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "HAnim", "HAnimSite", "children"],
            },
            { type: "separator" },
            {
               label: "Layer",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Layering", "Layer", "children"],
            },
            {
               label: "LayerSet",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Layering", "LayerSet", "layers"],
            },
            {
               label: "Viewport",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Layering", "Viewport", "children"],
            },
            { type: "separator" },
            {
               label: "LayoutGroup",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Layout", "LayoutGroup", "children"],
            },
            {
               label: "LayoutLayer",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Layout", "LayoutLayer", "children"],
            },
            {
               label: "ScreenGroup",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Layout", "ScreenGroup", "children"],
            },
            { type: "separator" },
            {
               label: "Anchor",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Navigation", "Anchor", "children"],
            },
            {
               label: "Billboard",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Navigation", "Billboard", "children"],
            },
            {
               label: "Collision",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Navigation", "Collision", "children"],
            },
            {
               label: "LOD",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Navigation", "LOD", "children"],
            },
            {
               label: "ViewpointGroup",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Navigation", "ViewpointGroup", "children"],
            },
            { type: "separator" },
            {
               label: "PickableGroup",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "Picking", "PickableGroup", "children"],
            },
            { type: "separator" },
            {
               label: "CollidableOffset",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "RigidBodyPhysics", "CollidableOffset", "collidable"],
            },
            {
               label: "CollidableShape",
               args: ["addParentGroup", element .attr ("id"), executionContext .getId (), node .getId (), "RigidBodyPhysics", "CollidableShape", "shape"],
            },
         ],
      },
      {
         label: _("Remove Parent"),
         enabled: parentNodeElement .hasClass ("node"),
         args: ["removeParent", element .attr ("id"), executionContext .getId (), node .getId ()],
      },
      { type: "separator" });
   }

   addUserDefinedField (id, executionContextId, nodeId, fieldId)
   {
      require ("../Controls/EditUserDefinedFieldPopover");

      const
         element          = $(`#${id}`),
         executionContext = this .objects .get (executionContextId),
         node             = this .objects .get (nodeId),
         field            = this .objects .get (fieldId),
         index            = node .getUserDefinedFields () .indexOf (field);

      element .find ("> .item") .editUserDefinedFieldPopover (executionContext, node, index < 0 ? 0 : index + 1);
   }

   editUserDefinedField (id, executionContextId, nodeId, fieldId)
   {
      require ("../Controls/EditUserDefinedFieldPopover");

      const
         element          = $(`#${id}`),
         executionContext = this .objects .get (executionContextId),
         node             = this .objects .get (nodeId),
         field            = this .objects .get (fieldId);

      element .find ("> .item") .editUserDefinedFieldPopover (executionContext, node, field);
   }

   deleteUserDefinedField (id, executionContextId, nodeId, fieldId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         node             = this .objects .get (nodeId),
         field            = this .objects .get (fieldId);

      Editor .removeUserDefinedField (executionContext, node, field);
   }

   addReference (protoId, protoFieldId, nodeId, fieldId)
   {
      const
         proto      = this .objects .get (protoId),
         protoField = this .objects .get (protoFieldId),
         node       = this .objects .get (nodeId),
         field      = this .objects .get (fieldId);

      Editor .addReference (proto, protoField, node, field);
   }

   removeReference (protoId, protoFieldId, nodeId, fieldId)
   {
      const
         proto      = this .objects .get (protoId),
         protoField = this .objects .get (protoFieldId),
         node       = this .objects .get (nodeId),
         field      = this .objects .get (fieldId);

      Editor .removeReference (proto, protoField, node, field);
   }

   resetToDefaultValue (id, executionContextId, nodeId, fieldId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         node             = this .objects .get (nodeId),
         field            = this .objects .get (fieldId);

      this .beginUndoSetFieldValue (node, field);

      Editor .resetToDefaultValue (executionContext, node, field);

      this .endUndoSetFieldValue (node, field);
   }

   triggerEvent (id, nodeId, fieldId)
   {
      const field = this .objects .get (fieldId);

      field .addEvent ();
   }

   editNode (id, executionContextId, nodeId)
   {
      require ("../Controls/EditNodePopover");

      const
         element = $(`#${id}`),
         node    = this .objects .get (nodeId);

      element .find ("> .item") .editNodePopover (node);
   }

   openLibrary (id, executionContextId, nodeId, fieldId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         node             = this .objects .get (nodeId),
         field            = this .objects .get (fieldId);

      require ("./Library") .open (executionContext, node, field);
   }

   addExportedNode (id, executionContextId, nodeId)
   {
      require ("../Controls/ExportNodePopover");

      const
         element = $(`#${id}`),
         node    = this .objects .get (nodeId);

      element .find ("> .item") .exportNodePopover (node);
   }

   editExportedNode (id)
   {
      require ("../Controls/ExportNodePopover");

      const
         element      = $(`#${id}`),
         exportedNode = this .objects .get (parseInt (element .attr ("exported-node-id")));

      element .find ("> .item") .exportNodePopover (exportedNode .getLocalNode (), exportedNode .getExportedName (), exportedNode .getDescription ());
   }

   removeExportedNode (id)
   {
      const
         element      = $(`#${id}`),
         exportedNode = this .objects .get (parseInt (element .attr ("exported-node-id")));

      Editor .removeExportedNode (exportedNode .getExecutionContext (), exportedNode .getExportedName ());
   }

   addImportedNode (id)
   {
      require ("../Controls/ImportNodePopover");

      const
         element      = $(`#${id}`),
         exportedNode = this .objects .get (parseInt (element .attr ("exported-node-id"))),
         inlineNode   = this .getNode (element .closest (".node", this .sceneGraph));

      element .find ("> .item") .importNodePopover (inlineNode, exportedNode .getExportedName (), "", exportedNode .getDescription ());
   }

   editImportedNode (id)
   {
      require ("../Controls/ImportNodePopover");

      const
         element      = $(`#${id}`),
         importedNode = this .objects .get (parseInt (element .attr ("imported-node-id")));

      element .find ("> .item") .importNodePopover (importedNode .getInlineNode (), importedNode .getExportedName (), importedNode .getImportedName (), importedNode .getDescription ());
   }

   removeImportedNode (id)
   {
      const
         element      = $(`#${id}`),
         importedNode = this .objects .get (parseInt (element .attr ("imported-node-id")));

      Editor .removeImportedNode (importedNode .getExecutionContext (), importedNode .getImportedName ());
   }

   addImportedNodeInstance (id)
   {
      const
         element          = $(`#${id}`),
         importedNode     = this .objects .get (parseInt (element .attr ("imported-node-id"))),
         executionContext = importedNode .getExecutionContext ();

      UndoManager .shared .beginUndo (_("Add Instance of Imported Node »%s«"), importedNode .getImportedName ());

      Editor .appendValueToArray (executionContext, executionContext, executionContext .rootNodes, importedNode .getInstance ());

      UndoManager .shared .endUndo ();
   }

   async cutNodes ()
   {
      const
         primary     = $(":is(.node, .proto, .externproto).primary"),
         selected    = this .sceneGraph .find (":is(.node, .proto, .externproto).manually"),
         selection   = selected .filter (primary) .length ? selected : primary,
         ids         = selection .map (function () { return this .id; }) .get (),
         elements    = ids .map (id => $(`#${id}`)),
         nodes       = elements .map (element => this .getNode ($(element)));

      UndoManager .shared .beginUndo (nodes .length === 1 ? _("Cut %d Node") : _("Cut %d Nodes"), nodes .length);

      await this .copyNodes (false);
      await this .deleteNodes ();

      UndoManager .shared .endUndo ();
   }

   async copyNodes ()
   {
      const
         primary     = $(":is(.node, .proto, .externproto, .imported-node.instance).primary"),
         selected    = this .sceneGraph .find (":is(.node, .proto, .externproto, .imported-node.instance).manually"),
         selection   = selected .filter (primary) .length ? selected : primary,
         ids         = selection .map (function () { return this .id; }) .get (),
         elements    = ids .map (id => $(`#${id}`)),
         nodes       = elements .map (element => this .getNode ($(element))),
         undoManager = new UndoManager ();

      undoManager .beginUndo ();

      for (const element of elements)
      {
         const node = this .getNode ($(element));

         if (!node ?.getType () .some (type => this .transformLikeNodes .has (type)))
            continue;

         Editor .setMatrixWithCenter (node, this .getModelMatrix (element), undefined, undoManager);
      }

      undoManager .endUndo ();

      const x3dSyntax = await Editor .exportX3D (this .executionContext, nodes, { importedNodes: true });

      //console .log (x3dSyntax)

      navigator .clipboard .writeText (x3dSyntax);

      undoManager .undo ();
   }

   async copyExternPrototype ()
   {
      const
         elements = $(".proto.primary, .proto.manually"),
         protos   = [... elements] .map (element => this .getNode ($(element)));

      const
         browser  = this .executionContext .getBrowser (),
         scene    = await browser .createScene (browser .getProfile ("Full")),
         worldURL = new URL (this .executionContext .worldURL),
         basename = path .basename (worldURL .pathname);

      scene .setMetaData ("base", this .executionContext .worldURL);

      for (const proto of protos)
      {
         const
            url         = `${basename}#${proto .getName ()}`,
            externproto = new X3D .X3DExternProtoDeclaration (scene, new X3D .MFString (url));

         scene .addExternProtoDeclaration (proto .getName (), externproto);
      }

      navigator .clipboard .writeText (scene .toXMLString ());

      scene .dispose ();
   }

   async pasteNodes (id, executionContextId, nodeId, fieldId, deselect)
   {
      // try
      {
         // if there is a selected field or node, update nodeId and fieldId.

         const
            primary                 = deselect ? $("") : $(".node.primary"),
            executionContextElement = primary .closest (".scene", this .sceneGraph),
            executionContext        = this .objects .get (executionContextId) ?? this .getNode (executionContextElement) ?? this .executionContext,
            targetNode              = this .objects .get (nodeId) ?? this .getNode (primary),
            targetField             = this .objects .get (fieldId) ?? this .getField (primary),
            numRootNodes            = executionContext .rootNodes .length,
            x3dSyntax               = await navigator .clipboard .readText (),
            destinationModelMatrix  = this .getModelMatrix ($(`.node[node-id=${targetNode ?.getId ()}]`));

         UndoManager .shared .beginUndo (_("Paste Nodes"));

         const nodes = await Editor .importX3D (executionContext, x3dSyntax);

         for (const node of nodes)
         {
            if (!node)
               continue;

            const
               containerField = $.try (() => node .getInnerNode () .getContainerField ()) ?? node .getContainerField (),
               field          = targetField ?? $.try (() => targetNode ?.getField (containerField));

            if (!field)
               continue;

            // Adjust matrix.

            if (node .getType () .some (type => this .transformLikeNodes .has (type)))
            {
               const
                  sourceModelMatrix = node .getMatrix (),
                  matrix            = destinationModelMatrix .copy () .inverse () .multLeft (sourceModelMatrix);

               Editor .setMatrixWithCenter (node, matrix);
            }

            // Move node.

            switch (field .getType ())
            {
               case X3D .X3DConstants .SFNode:
               {
                  Editor .setFieldValue (executionContext, targetNode, field, node);
                  Editor .removeValueFromArray (executionContext, executionContext, executionContext .rootNodes, numRootNodes);
                  break;
               }
               case X3D .X3DConstants .MFNode:
               {
                  Editor .insertValueIntoArray (executionContext, targetNode, field, field .length, node);
                  Editor .removeValueFromArray (executionContext, executionContext, executionContext .rootNodes, numRootNodes);
                  break;
               }
            }
         }

         UndoManager .shared .endUndo ();

         // Expand to pasted nodes and select them.

         await this .browser .nextFrame ();

         this .deselectAll ();

         for (const node of nodes .filter (node => node))
         {
            this .expandTo (node);

            const
               containerField = $.try (() => node .getInnerNode () .getContainerField ()) ?? node .getContainerField (),
               field          = targetField ?? $.try (() => targetNode ?.getField (containerField)) ?? executionContext .rootNodes;

            const parentElement = $(`.field[field-id=${field .getId ()}] > .subtree > ul, .root-nodes[field-id=${field .getId ()}] > ul`);

            this .selectNodeElement (parentElement .find (`> :is(.node, .imported-node)[node-id="${node .getId ()}"]`), { add: true });
         }
      }
      // catch (error)
      // {
      //    // Catch "Document is not focused." from navigator.clipboard.readText.
      //    console .error (`Paste failed: ${error .message}`);
      // }
   }

   deleteNodes ()
   {
      const
         primary   = $(".node.primary, .imported-node.instance.primary"),
         selected  = this .sceneGraph .find (".node.manually, .imported-node.instance.manually"),
         selection = !primary .length || selected .filter (primary) .length ? selected : primary,
         ids       = selection .map (function () { return this .id; }) .get ();

      if (ids .length > 1)
         UndoManager .shared .beginUndo (_("Delete %s Nodes"), ids .length);
      else if (ids .length === 1)
         UndoManager .shared .beginUndo (_("Delete Node %s"), this .getNode ($(`#${ids [0]}`)) ?.getTypeName () ?? "NULL");
      else
         return;

      for (const id of ids .reverse ())
      {
         const
            element                 = $(`#${id}`),
            parentFieldElement      = element .closest (".field, .scene", this .sceneGraph),
            parentNodeElement       = parentFieldElement .closest (".node, .scene, .proto", this .sceneGraph),
            parentNode              = this .getNode (parentNodeElement),
            parentField             = parentFieldElement .hasClass ("scene") ? parentNode .rootNodes : this .getField (parentFieldElement),
            index                   = parseInt (element .attr ("index")),
            executionContextElement = element .closest (".scene", this .sceneGraph),
            executionContext        = this .getNode (executionContextElement);

         switch (parentField .getType ())
         {
            case X3D .X3DConstants .SFNode:
               Editor .setFieldValue (executionContext, parentNode, parentField, null);
               break;
            case X3D .X3DConstants .MFNode:
               Editor .removeValueFromArray (executionContext, parentNode, parentField, index);
               break;
         }
      }

      UndoManager .shared .endUndo ();
   }

   addClone (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         node             = this .objects .get (nodeId);

      UndoManager .shared .beginUndo (_("Add Clone"));

      Editor .appendValueToArray (executionContext, executionContext, executionContext .rootNodes, node);

      UndoManager .shared .endUndo ();
   }

   unlinkClone (id, executionContextId, nodeId)
   {
      const
         element            = $(`#${id}`),
         executionContext   = this .objects .get (executionContextId),
         parentFieldElement = element .closest (".field, .scene", this .sceneGraph),
         parentNodeElement  = parentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
         parentNode         = this .getNode (parentNodeElement),
         parentField        = parentFieldElement .hasClass ("scene") ? parentNode .rootNodes : this .getField (parentFieldElement),
         node               = this .objects .get (nodeId),
         copy               = node .copy (executionContext),
         index              = parseInt (element .attr ("index"));

      copy .setup ();

      UndoManager .shared .beginUndo (_("Unlink Clone"));

      if (node .getName ())
         Editor .updateNamedNode (executionContext, executionContext .getUniqueName (node .getName ()), copy);

      switch (parentField .getType ())
      {
         case X3D .X3DConstants .SFNode:
         {
            Editor .setFieldValue (executionContext, parentNode, parentField, copy);
            break;
         }
         case X3D .X3DConstants .MFNode:
         {
            Editor .removeValueFromArray (executionContext, parentNode, parentField, index);
            Editor .insertValueIntoArray (executionContext, parentNode, parentField, index, copy);
            break;
         }
      }

      UndoManager .shared .endUndo ();

      if (element .hasClass ("selected"))
         require ("../Application/Selection") .add (copy);
   }

   async addParentGroup (id, executionContextId, nodeId, component, typeName, fieldName)
   {
      const
         element                = $(`#${id}`),
         executionContext       = this .objects .get (executionContextId),
         childNode              = this .objects .get (nodeId),
         childIndex             = parseInt (element .attr ("index")),
         parentFieldElement     = element .closest (".field, .scene", this .sceneGraph),
         parentNodeElement      = parentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
         parentNode             = this .getNode (parentNodeElement),
         parentField            = parentFieldElement .hasClass ("scene") ? parentNode .rootNodes : this .getField (parentFieldElement);

      UndoManager .shared .beginUndo (_("Add Parent %s to Node %s"), typeName, childNode .getTypeName ());

      await Editor .addComponent (executionContext, component);

      // Create new parent node.

      const
         node  = executionContext .createNode (typeName) .getValue (),
         field = node .getField (fieldName);

      switch (typeName)
      {
         case "Switch":
         {
            node ._whichChoice = 0;
            break;
         }
      }

      // Add primary node to new parent node.

      if (field .getType () === X3D .X3DConstants .MFNode)
         Editor .insertValueIntoArray (executionContext, node, field, 0, childNode);
      else
         Editor .setFieldValue (executionContext, node, field, childNode);

      // Insert new parent node.

      switch (parentField .getType ())
      {
         case X3D .X3DConstants .SFNode:
            Editor .setFieldValue (executionContext, parentNode, parentField, node);
            break;
         case X3D .X3DConstants .MFNode:
            Editor .insertValueIntoArray (executionContext, parentNode, parentField, childIndex, node);
            Editor .removeValueFromArray (executionContext, parentNode, parentField, childIndex + 1);
            break;
      }

      if (field .getType () === X3D .X3DConstants .MFNode)
      {
         const
            selectedNodes          = Array .from (this .sceneGraph .find (":is(.node, .imported-node.instance):is(.manually,.primary)"), e => this .getNode ($(e))),
            selectedElements       = Array .from (this .sceneGraph .find (":is(.node, .imported-node.instance).manually"), e => $(e)),
            destinationModelMatrix = this .getModelMatrix (parentNodeElement);

         // Add other selected nodes.

         const otherElements = selectedElements
            .filter (e => e [0] !== element [0])
            .sort ((a, b) => b .attr ("index") - a .attr ("index"));

         for (const otherElement of otherElements)
         {
            const
               otherChildNode          = this .getNode (otherElement),
               otherChildIndex         = parseInt (otherElement .attr ("index")),
               otherParentFieldElement = otherElement .closest (".field, .scene", this .sceneGraph),
               otherParentNodeElement  = otherParentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
               otherParentNode         = this .getNode (otherParentNodeElement),
               otherParentField        = otherParentFieldElement .hasClass ("scene") ? otherParentNode .rootNodes : this .getField (otherParentFieldElement);

            // Adjust matrix.

            if (otherParentField !== parentField)
            {
               if (otherChildNode .getType () .some (type => this .transformLikeNodes .has (type)))
               {
                  const
                     sourceModelMatrix = this .getModelMatrix (otherElement),
                     matrix            = destinationModelMatrix .copy () .inverse () .multLeft (sourceModelMatrix);

                  Editor .setMatrixWithCenter (otherChildNode, matrix);
               }
            }

            // Move node.

            Editor .insertValueIntoArray (executionContext, node, field, 1, otherChildNode);

            switch (otherParentField .getType ())
            {
               case X3D .X3DConstants .SFNode:
                  Editor .setFieldValue (executionContext, otherParentNode, otherParentField, null);
                  break;
               case X3D .X3DConstants .MFNode:
                  Editor .removeValueFromArray (executionContext, otherParentNode, otherParentField, otherChildIndex);
                  break;
            }
         }

         // Reorder nodes.

         Editor .setFieldValue (executionContext, node, field, selectedNodes);
      }

      UndoManager .shared .endUndo ();

      await this .browser .nextFrame ();

      this .expandTo (node, { expandObject: true });

      const groupElement = this .sceneGraph .find (`.node[node-id=${node .getId ()}]`);

      this .selectNodeElement (groupElement);
   }

   removeParent (id, executionContextId, nodeId)
   {
      const
         element             = $(`#${id}`),
         executionContext    = this .objects .get (executionContextId),
         childNode           = this .objects .get (nodeId),
         parentFieldElement  = element .closest (".field, .scene", this .sceneGraph),
         parentNodeElement   = parentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
         parentNode          = this .getNode (parentNodeElement),
         parentField         = parentFieldElement .hasClass ("scene") ? parentNode .rootNodes : this .getField (parentFieldElement),
         parentIndex         = parseInt (parentNodeElement .attr ("index")),
         parent2FieldElement = parentNodeElement .closest (".field, .scene", this .sceneGraph),
         parent2NodeElement  = parent2FieldElement .closest (".node, .proto, .scene", this .sceneGraph),
         parent2Node         = this .getNode (parent2NodeElement),
         parent2Field        = parent2FieldElement .hasClass ("scene") ? parent2Node .rootNodes : this .getField (parent2FieldElement);

      UndoManager .shared .beginUndo (_("Remove Parent of %s"), childNode .getTypeName ());

      if (parent2Field instanceof X3D .X3DArrayField)
      {
         if (parentField instanceof X3D .X3DArrayField)
         {
            const length = parentField .length;

            for (let i = 0; i < length; ++ i)
               Editor .insertValueIntoArray (executionContext, parent2Node, parent2Field, parentIndex + i, parentField [i]);

            Editor .removeValueFromArray (executionContext, parent2Node, parent2Field, parentIndex + length);
         }
         else
         {
            Editor .insertValueIntoArray (executionContext, parent2Node, parent2Field, parentIndex, childNode);
            Editor .removeValueFromArray (executionContext, parent2Node, parent2Field, parentIndex + 1);
         }
      }
      else
      {
         Editor .setFieldValue (executionContext, parent2Node, parent2Field, childNode);
      }

      UndoManager .shared .endUndo ();
   }

   setOrientation (id, executionContextId, nodeId)
   {
      const
         element              = $(`#${id}`),
         executionContext     = this .objects .get (executionContextId),
         textureProjectorNode = this .objects .get (nodeId);

      require ("../Controls/SetOrientationPopover");

      element .find ("> .item") .setOrientationPopover (executionContext, textureProjectorNode);
   }

   transformToZero (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         transformNode    = this .objects .get (nodeId);

      Editor .transformToZero (executionContext, [transformNode]);
   }

   removeEmptyGroups ()
   {
      const
         selection = this .sceneGraph .find (".node.primary, .node.manually"),
         ids       = selection .map (function () { return this .id; }) .get (),
         nodes     = ids .length ? ids .map (id => this .getNode ($(`#${id}`))) : this .executionContext .rootNodes;

      Editor .removeEmptyGroups (this .executionContext, nodes);
   }

   convertImageTextureToPixelTexture (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         imageTextureNode = this .objects .get (nodeId),
         transparent      = imageTextureNode .isTransparent (),
         width            = imageTextureNode .getWidth (),
         height           = imageTextureNode .getHeight (),
         data             = new DataView (imageTextureNode .getTextureData () .buffer),
         pixelTextureNode = executionContext .createNode ("PixelTexture") .getValue ();

      pixelTextureNode ._image .width      = width;
      pixelTextureNode ._image .height     = height;
      pixelTextureNode ._image .comp       = transparent ? 4 : 3;
      pixelTextureNode ._textureProperties = imageTextureNode ._textureProperties;

      // Flip image and set pixels.

      const array = pixelTextureNode ._image .array;

      for (let y = 0; y < height; ++ y)
      {
         for (let x = 0; x < width; ++ x)
         {
            const
               a = y * width + x,
               d = (height - y - 1) * width + x;

            array [a] = transparent ? data .getUint32 (d * 4) : data .getUint32 (d * 4) >>> 8;
         }
      }

      // Add undo step.

      UndoManager .shared .beginUndo (_("Convert Node to PixelTexture"));

      if (imageTextureNode .getName ())
         Editor .updateNamedNode (executionContext, imageTextureNode .getName (), pixelTextureNode);

      Editor .replaceAllOccurrences (executionContext, imageTextureNode, pixelTextureNode);

      UndoManager .shared .endUndo ();
   }

   async updatePixelTextureFromFile (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         pixelTextureNode = this .objects .get (nodeId);

      const
         defaultPath = $.try (() => path .dirname (url .fileURLToPath (executionContext .getWorldURL ()))),
         filters     = [{ name: _("All Files"), extensions: ["*"] }];

      const response = await electron .ipcRenderer .invoke ("file-path", { type: "open", defaultPath, filters, properties: [ ] });

      if (response .canceled)
         return;

      const imageTextureNode = executionContext .createNode ("ImageTexture") .getValue ();

      imageTextureNode ._url               = response .filePaths .map (filePath => encodeURI (filePath));
      imageTextureNode ._textureProperties = pixelTextureNode ._textureProperties;

      await imageTextureNode .loading () .catch (Function .prototype);

      if (imageTextureNode .checkLoadState () === X3D .X3DConstants .FAILED_STATE)
         return;

      const
         transparent = imageTextureNode .isTransparent (),
         width       = imageTextureNode .getWidth (),
         height      = imageTextureNode .getHeight (),
         data        = new DataView (imageTextureNode .getTextureData () .buffer),
         image       = new X3D .SFImage (width, height, transparent ? 4 : 3);

      // Flip image and set pixels.

      const array = image .array;

      for (let y = 0; y < height; ++ y)
      {
         for (let x = 0; x < width; ++ x)
         {
            const
               a = y * width + x,
               d = (height - y - 1) * width + x;

            array [a] = transparent ? data .getUint32 (d * 4) : data .getUint32 (d * 4) >>> 8;
         }
      }

      // Add undo step.

      UndoManager .shared .beginUndo (_("Update Image from File"));

      Editor .setFieldValue (executionContext, pixelTextureNode, pixelTextureNode ._image, image);

      UndoManager .shared .endUndo ();
   }

   async negateNormalVectors (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         normalNode       = this .objects .get (nodeId),
         normals          = normalNode ._vector .map (v => v .negate ());

      // Add undo step.

      UndoManager .shared .beginUndo (_("Negate Normal Vectors"));

      Editor .setFieldValue (executionContext, normalNode, normalNode ._vector, normals);

      UndoManager .shared .endUndo ();
   }

   convertToPhysicalMaterial (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         materialNode     = this .objects .get (nodeId);

      // Add undo step.

      UndoManager .shared .beginUndo (_("Convert Node to PhysicalMaterial"));

      const physicalMaterialNode = Editor .convertPhongToPhysical (executionContext, new X3D .SFNode (materialNode));

      if (materialNode .getName ())
         Editor .updateNamedNode (executionContext, materialNode .getName (), physicalMaterialNode);

      Editor .replaceAllOccurrences (executionContext, materialNode, physicalMaterialNode);

      UndoManager .shared .endUndo ();
   }

   async convertPixelTextureToImageTexture (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         pixelTextureNode = this .objects .get (nodeId),
         width            = pixelTextureNode .getWidth (),
         height           = pixelTextureNode .getHeight (),
         data             = pixelTextureNode .getTextureData (),
         imageTextureNode = executionContext .createNode ("ImageTexture") .getValue ();

      // Create canvas

      const
         canvas  = document .createElement ("canvas"),
         context = canvas .getContext ("bitmaprenderer"),
         imgData = new Uint8ClampedArray (width * height * 4);

      canvas .width  = width;
      canvas .height = height;

      // Flip image and set pixels.

      for (let y = 0; y < height; ++ y)
      {
         for (let x = 0; x < width; ++ x)
         {
            const
               i = y * width + x,
               d = (height - y - 1) * width + x;

            for (let c = 0; c < 4; ++ c)
               imgData [i * 4 + c] = data [d * 4 + c];
         }
      }

      // Create data URL.

      const bitmap = await createImageBitmap (new ImageData (imgData, width, height), { premultiplyAlpha: "none" });

      context .transferFromImageBitmap (bitmap);

      imageTextureNode ._url = [canvas .toDataURL ("image/png")];

      // Add undo step.

      UndoManager .shared .beginUndo (_("Convert Node to ImageTexture"));

      if (pixelTextureNode .getName ())
         Editor .updateNamedNode (executionContext, pixelTextureNode .getName (), imageTextureNode);

      Editor .replaceAllOccurrences (executionContext, pixelTextureNode, imageTextureNode);

      UndoManager .shared .endUndo ();
   }

   openFileInNewTab (fileURL)
   {
      electron .ipcRenderer .invoke ("open-files", [fileURL]);
   }

   async foldInlineBackIntoScene (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         inlineNode       = this .objects .get (nodeId);

      if (inlineNode .getInternalScene () .rootNodes .length === 0)
         return;

      UndoManager .shared .beginUndo (_("Fold Inline Back into Scene"));

      const
         rootNodes     = executionContext .rootNodes .copy (),
         nodesToExport = [... inlineNode .getInternalScene () .rootNodes] .map (node => node .getValue ()),
         x3dSyntax     = await Editor .exportX3D (inlineNode .getInternalScene (), nodesToExport, { importedNodes: true }),
         nodes         = await Editor .importX3D (executionContext, x3dSyntax);

      // Remove imported nodes from root nodes.

      Editor .setFieldValue (executionContext, executionContext, executionContext .rootNodes, rootNodes);

      // Create Inline node.

      let childNode;

      switch (nodes .length)
      {
         case 1:
         {
            childNode = nodes [0];
            break;
         }
         default:
         {
            await Editor .addComponent (executionContext, "Grouping");

            childNode = executionContext .createNode ("Group") .getValue ();

            childNode ._children = nodes;

            if (inlineNode .getName ())
               Editor .updateNamedNode (executionContext, inlineNode .getName (), childNode);

            break;
         }
      }

      // Insert Inline node.

      Editor .replaceAllOccurrences (executionContext, inlineNode, childNode);

      UndoManager .shared .endUndo ();

      if (nodes .length < 2)
         return;

      await this .browser .nextFrame ();

      this .expandTo (childNode, { expandObject: true });
   }

   async foldInlineGeometryBackIntoScene (id, executionContextId, nodeId)
   {
      const
         executionContext   = this .objects .get (executionContextId),
         inlineGeometryNode = this .objects .get (nodeId);

      UndoManager .shared .beginUndo (_("Fold InlineGeometry Back into Scene"));

      const
         rootNodes     = executionContext .rootNodes .copy (),
         nodesToExport = [inlineGeometryNode .getInnerNode ()],
         x3dSyntax     = await Editor .exportX3D (inlineGeometryNode .getInternalScene (), nodesToExport),
         nodes         = await Editor .importX3D (executionContext, x3dSyntax),
         geometryNode  = nodes [0];

      // Remove imported nodes from root nodes.

      Editor .setFieldValue (executionContext, executionContext, executionContext .rootNodes, rootNodes);

      // Insert InlineGeometry node.

      Editor .replaceAllOccurrences (executionContext, inlineGeometryNode, geometryNode);

      UndoManager .shared .endUndo ();

      await this .browser .nextFrame ();

      this .expandTo (geometryNode, { expandObject: true });
   }

   protocolToMimeType = new Map ([
      ["ecmascript:", "application/ecmascript"],
      ["javascript:", "application/javascript"],
      ["vrmlscript:", "application/vrmlscript"],
   ]);

   mimeTypeToProtocol = new Map (Array .from (this .protocolToMimeType .entries (), entry => entry .reverse ()));

   async saveDataUrlToFile (id, executionContextId, nodeId)
   {
      try
      {
         const
            executionContext = this .objects .get (executionContextId),
            urlObject        = this .objects .get (nodeId),
            index            = urlObject ._url .findIndex (fileURL => fileURL .match (/^\s*(?:data|ecmascript|javascript|vrmlscript):/s)),
            dataURL          = Editor .decodeURI (urlObject ._url [index]),
            protocol         = dataURL .match (/^\s*(?:data|ecmascript|javascript|vrmlscript):/s),
            match            = dataURL .match (/^\s*data:(.*?)(?:;charset=(.*?))?(?:;(base64))?,/s),
            isData           = protocol [0] === "data:";

         if (!((isData && match) || !isData))
            return;

         // Open dialog.

         const
            name             = urlObject .getName () ,
            mimeType         = isData ? match [1] || "text/plain" : this .protocolToMimeType .get (protocol [0]),
            extension        = mime .extension (mimeType),
            defaultDirectory = $.try (() => path .dirname (url .fileURLToPath (executionContext .getWorldURL ()))),
            desktop          = await electron .ipcRenderer .invoke ("path", "desktop"),
            defaultPath      = name ? path .join (defaultDirectory ?? desktop, `${name}.${extension}`) : (defaultDirectory ?? desktop);

         const filters = extension
               ? [{ name: _(`${extension .toUpperCase ()} Document`), extensions: [extension] }]
               : [{ name: _("All Files"), extensions: ["*"] }];

         const response = await electron .ipcRenderer .invoke ("file-path", { type: "save", defaultPath, filters });

         if (response .canceled)
            return;

         // Create file.

         const
            data   = dataURL .substring (dataURL .indexOf (isData ? "," : ":") + 1),
            buffer = Buffer .from (data, isData && match [3] === "base64" ? "base64" : "utf8");

         fs .writeFileSync (response .filePath, buffer);

         // Add undo step.

         const value = urlObject ._url .toSpliced (index, 1, Editor .relativePath (executionContext, response .filePath));

         UndoManager .shared .beginUndo (_("Save Data URL to File"));

         Editor .setFieldValue (executionContext, urlObject, urlObject ._url, value);

         UndoManager .shared .endUndo ();
      }
      catch (error)
      {
         console .error (error);
      }
   }

   textTypes = new Set ([
      "text/plain",
      "application/ecmascript",
      "application/javascript",
      "application/vrmlscript",
      "x-shader/x-vertex",
      "x-shader/x-fragment",
   ]);

   async embedExternalResourceAsDataURL (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         urlObject        = this .objects .get (nodeId);

      for (const url of urlObject ._url)
      {
         if (url .match (/^\s*(?:data|ecmascript|javascript|vrmlscript):/s))
            continue;

         const
            fileURL  = new URL (url, executionContext .getWorldURL ()),
            response = await fetch (fileURL);

         // console .log (fileURL .href);
         // console .log (response .ok);

         if (!response .ok)
            continue;

         const mimeType = mime .lookup (fileURL .pathname)
               || response .headers .get ("content-type") ?.replace (/;.*$/, "")
               || "application/octet-stream";

         const buffer = Buffer .from (await response .arrayBuffer ());

         // Add undo step.

         const value = urlObject ._url .copy ();

         if (this .mimeTypeToProtocol .has (mimeType))
            value .unshift (`${this .mimeTypeToProtocol .get (mimeType)}${buffer .toString ('utf8')}`);
         else if (this .textTypes .has (mimeType))
            value .unshift (encodeURI (`data:${mimeType},${buffer .toString ('utf8')}`));
         else
            value .unshift (`data:${mimeType};base64,${buffer .toString ('base64')}`);

         UndoManager .shared .beginUndo (_("Embed External Resource as Data URL"));

         Editor .setFieldValue (executionContext, urlObject, urlObject ._url, value);

         UndoManager .shared .endUndo ();
         break;
      }
   }

   moveViewpointToUserPosition (id, executionContextId, nodeId)
   {
      const
         layerNode        = this .getLayer ($(`#${id}`)),
         activeViewpoint  = layerNode .getViewpoint (),
         viewpointNode    = this .objects .get (nodeId),
         position         = activeViewpoint .getUserPosition (),
         orientation      = activeViewpoint .getUserOrientation (),
         centerOfRotation = activeViewpoint .getUserCenterOfRotation (),
         fieldOfView      = activeViewpoint .getUserFieldOfView ();

      Editor .moveViewpoint (viewpointNode, position, orientation, centerOfRotation, fieldOfView);
   }

   async determineBoundingBoxFromScratch (id, executionContextId, nodeId)
   {
      const node = this .objects .get (nodeId);

      UndoManager .shared .beginUndo (_("Determine Bounding Box from Scratch"));

      Editor .setFieldValue (node .getExecutionContext (), node, node ._bboxSize,   new X3D .Vector3 (-1, -1, -1));
      Editor .setFieldValue (node .getExecutionContext (), node, node ._bboxCenter, new X3D .Vector3 ());

      await this .browser .nextFrame ();

      const bbox = node .getBBox (new X3D .Box3 ());

      Editor .setFieldValue (node .getExecutionContext (), node, node ._bboxSize,   bbox .size);
      Editor .setFieldValue (node .getExecutionContext (), node, node ._bboxCenter, bbox .center);

      UndoManager .shared .endUndo ();
   }

   removeCustomBoundingBox (id, executionContextId, nodeId)
   {
      const node = this .objects .get (nodeId);

      UndoManager .shared .beginUndo (_("Remove Custom Bounding Box"));

      Editor .setFieldValue (node .getExecutionContext (), node, node ._bboxSize,   new X3D .Vector3 (-1, -1, -1));
      Editor .setFieldValue (node .getExecutionContext (), node, node ._bboxCenter, new X3D .Vector3 ());

      UndoManager .shared .endUndo ();
   }

   async convertNodeToInlineFile (id, executionContextId, nodeId, typeName)
   {
      try
      {
         const
            executionContext = this .objects .get (executionContextId),
            childNode        = this .objects .get (nodeId),
            name             = childNode .getDisplayName (),
            defaultDirectory = $.try (() => path .dirname (url .fileURLToPath (executionContext .getWorldURL ()))),
            desktop          = await electron .ipcRenderer .invoke ("path", "desktop"),
            defaultPath      = name ? path .join (defaultDirectory ?? desktop, `${name}.x3d`) : (defaultDirectory ?? desktop),
            response         = await electron .ipcRenderer .invoke ("file-path", { type: "save", defaultPath });

         if (response .canceled)
            return;

         // Create inline file.

         await Editor .convertNodesToInlineFile (executionContext, [childNode], response .filePath);

         // Create Inline node.

         switch (typeName)
         {
            case "Inline":
               UndoManager .shared .beginUndo (_("Convert Node to Inline File"));
               break;
            case "InlineGeometry":
               UndoManager .shared .beginUndo (_("Convert Node to InlineGeometry"));
               break;
         }

         await Editor .addComponent (executionContext, "Networking");

         const inlineNode = executionContext .createNode (typeName) .getValue ();

         inlineNode ._url = [Editor .relativePath (executionContext, response .filePath)];

         if (childNode .getName ())
            Editor .updateNamedNode (executionContext, childNode .getName (), inlineNode);

         // Insert Inline node.

         Editor .replaceAllOccurrences (executionContext, childNode, inlineNode);

         UndoManager .shared .endUndo ();

         await this .browser .nextFrame ();

         this .expandTo (inlineNode);
      }
      catch (error)
      {
         console .error (error);
      }
   }

   addNormalsToGeometry (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         node             = this .objects .get (nodeId);

      UndoManager .shared .beginUndo (_("Add Normals to %s"), node .getTypeName ());

      for (const type of node .getType () .toReversed ())
      {
         switch (type)
         {
            case X3D .X3DConstants .ElevationGrid:
            case X3D .X3DConstants .GeoElevationGrid:
            {
               const
                  xDimension      = node ._xDimension .getValue (),
                  zDimension      = node ._zDimension .getValue (),
                  normalPerVertex = node ._normalPerVertex .getValue (),
                  coordIndex      = node .createCoordIndex (),
                  points          = node .createPoints (),
                  normals         = node .createNormals (points, coordIndex, Math .PI),
                  normalNode      = executionContext .createNode ("Normal") .getValue (),
                  vector          = normalNode ._vector;

               if (normalPerVertex)
               {
                  for (let z = 0; z < zDimension; ++ z)
                  {
                     const
                        s = (xDimension - 1) * 6,
                        b = z < zDimension - 1 ? 0 : 1 - s;

                     for (let x = 0; x < xDimension; ++ x)
                     {
                        const
                           r = x < xDimension - 1 ? 0 : -1,
                           l = r && b ? -2 : 0,
                           i = x * 6 + z * s + r + b + l;

                        vector .push (normals [i]);
                     }
                  }
               }
               else
               {
                  for (let i = 0, length = normals .length; i < length; i += 6)
                     vector .push (normals [i] .add (normals [i + 3]) .normalize ());
               }

               Editor .setFieldValue (executionContext, node, node ._normal, normalNode);
               break;
            }
            case X3D .X3DConstants .IndexedFaceSet:
            {
               const
                  coordIndex      = node ._coordIndex,
                  normalPerVertex = node ._normalPerVertex .getValue (),
                  polygons        = node .triangulate (),
                  normals         = node .createNormals (polygons),
                  normalNode      = executionContext .createNode ("Normal") .getValue (),
                  vector          = normalNode ._vector;

               if (normalPerVertex)
               {
                  const creaseAngle = X3D .Algorithm .clamp (node ._creaseAngle .getValue (), 0, Math .PI);

                  if (Math .abs (creaseAngle - Math .PI) < 0.1)
                  {
                     for (const [i, index] of coordIndex .entries ())
                     {
                        if (index < 0)
                           continue;

                        vector [index] = normals [i];
                     }
                  }
                  else
                  {
                     const normalIndex = new X3D .MFInt32 ();

                     for (const [i, index] of coordIndex .entries ())
                     {
                        if (index < 0)
                        {
                           normalIndex .push (-1);
                        }
                        else
                        {
                           normalIndex .push (vector .length);
                           vector .push (normals [i]);
                        }
                     }

                     Editor .setFieldValue (executionContext, node, node ._normalIndex, normalIndex);
                  }
               }
               else
               {
                  let face = 0;

                  for (const [i, index] of coordIndex .entries ())
                  {
                     if (index < 0)
                     {
                        vector .length = ++ face;
                     }
                     else if (vector .length === face)
                     {
                        vector .push (normals [i]);
                     }
                  }
               }

               Editor .setFieldValue (executionContext, node, node ._normal, normalNode);
               break;
            }
            case X3D .X3DConstants .X3DComposedGeometryNode:
            {
               const
                  normalPerVertex    = node ._normalPerVertex .getValue (),
                  verticesPerPolygon = node .getVerticesPerPolygon (),
                  numVertices        = node .getNumVertices (),
                  normals            = node .createNormals (verticesPerPolygon, numVertices),
                  normalNode         = executionContext .createNode ("Normal") .getValue (),
                  vector             = normalNode ._vector;

               for (let i = 0; i < numVertices; ++ i)
               {
                  const
                     face  = Math .floor (i / verticesPerPolygon),
                     index = node .getPolygonIndex (i);

                  vector [normalPerVertex ? index : face] = normals [i];
               }

               Editor .setFieldValue (executionContext, node, node ._normal, normalNode);
               break;
            }
            default:
               continue;
         }

         break;
      }

      UndoManager .shared .endUndo ();
   }

   removeNormalsFromGeometry (id, executionContextId, nodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         node             = this .objects .get (nodeId);

      UndoManager .shared .beginUndo (_("Remove Normals from %s"), node .getTypeName ());

      for (const type of node .getType () .toReversed ())
      {
         switch (type)
         {
            case X3D .X3DConstants .IndexedFaceSet:
            {
               Editor .resetToDefaultValue (executionContext, node, node ._normalIndex);
               Editor .resetToDefaultValue (executionContext, node, node ._normal);
               break;
            }
            case X3D .X3DConstants .ElevationGrid:
            case X3D .X3DConstants .GeoElevationGrid:
            case X3D .X3DConstants .IndexedQuadSet:
            case X3D .X3DConstants .IndexedTriangleFanSet:
            case X3D .X3DConstants .IndexedTriangleSet:
            case X3D .X3DConstants .IndexedTriangleStripSet:
            case X3D .X3DConstants .QuadSet:
            case X3D .X3DConstants .TriangleFanSet:
            case X3D .X3DConstants .TriangleSet:
            case X3D .X3DConstants .TriangleStripSet:
            {
               Editor .resetToDefaultValue (executionContext, node, node ._normal);
               break;
            }
            default:
               continue;
         }

         break;
      }

      UndoManager .shared .endUndo ();
   }

   toIndexedTriangleSet (id, executionContextId, nodeId)
   {
      const
         element            = $(`#${id}`),
         executionContext   = this .objects .get (executionContextId),
         parentFieldElement = element .closest (".field, .scene", this .sceneGraph),
         parentNodeElement  = parentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
         parentNode         = this .getNode (parentNodeElement),
         parentField        = parentFieldElement .hasClass ("scene") ? parentNode .rootNodes : this .getField (parentFieldElement),
         node               = this .objects .get (nodeId),
         primitive          = node .toIndexedTriangleSet (executionContext),
         index              = parseInt (element .attr ("index"));

      UndoManager .shared .beginUndo (_("Convert Node to IndexedTriangleSet"));

      if (node .getName ())
         Editor .updateNamedNode (executionContext, executionContext .getUniqueName (node .getName ()), primitive);

      switch (parentField .getType ())
      {
         case X3D .X3DConstants .SFNode:
         {
            Editor .setFieldValue (executionContext, parentNode, parentField, primitive);
            break;
         }
         case X3D .X3DConstants .MFNode:
         {
            Editor .removeValueFromArray (executionContext, parentNode, parentField, index);
            Editor .insertValueIntoArray (executionContext, parentNode, parentField, index, primitive);
            break;
         }
      }

      UndoManager .shared .endUndo ();

      if (element .hasClass ("selected"))
         require ("../Application/Selection") .add (primitive);
   }

   toPrimitive (id, executionContextId, nodeId)
   {
      const
         element            = $(`#${id}`),
         executionContext   = this .objects .get (executionContextId),
         parentFieldElement = element .closest (".field, .scene", this .sceneGraph),
         parentNodeElement  = parentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
         parentNode         = this .getNode (parentNodeElement),
         parentField        = parentFieldElement .hasClass ("scene") ? parentNode .rootNodes : this .getField (parentFieldElement),
         node               = this .objects .get (nodeId),
         primitive          = node .toPrimitive (executionContext),
         index              = parseInt (element .attr ("index"));

      UndoManager .shared .beginUndo (_("Convert Node to Next Lower Primitive"));

      if (node .getName ())
         Editor .updateNamedNode (executionContext, executionContext .getUniqueName (node .getName ()), primitive);

      switch (parentField .getType ())
      {
         case X3D .X3DConstants .SFNode:
         {
            Editor .setFieldValue (executionContext, parentNode, parentField, primitive);
            break;
         }
         case X3D .X3DConstants .MFNode:
         {
            Editor .removeValueFromArray (executionContext, parentNode, parentField, index);
            Editor .insertValueIntoArray (executionContext, parentNode, parentField, index, primitive);
            break;
         }
      }

      UndoManager .shared .endUndo ();

      if (element .hasClass ("selected"))
         require ("../Application/Selection") .add (primitive);
   }

   async unwrapInnerNode (id, executionContextId, nodeId)
   {
      const
         element            = $(`#${id}`),
         executionContext   = this .objects .get (executionContextId),
         parentFieldElement = element .closest (".field, .scene", this .sceneGraph),
         parentNodeElement  = parentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
         parentNode         = this .getNode (parentNodeElement),
         parentField        = parentFieldElement .hasClass ("scene") ? parentNode .rootNodes : this .getField (parentFieldElement),
         node               = this .objects .get (nodeId),
         x3dSyntax          = await Editor .exportX3D (this .executionContext, [node .getInnerNode ()]),
         importedNodes      = await Editor .importX3D (this .executionContext, x3dSyntax),
         innerNode          = importedNodes [0],
         index              = parseInt (element .attr ("index"));

      this .executionContext .rootNodes .length -= importedNodes .length;

      UndoManager .shared .beginUndo (_("Convert Node to Next Lower Primitive"));

      switch (parentField .getType ())
      {
         case X3D .X3DConstants .SFNode:
         {
            Editor .setFieldValue (executionContext, parentNode, parentField, innerNode);
            break;
         }
         case X3D .X3DConstants .MFNode:
         {
            Editor .removeValueFromArray (executionContext, parentNode, parentField, index);
            Editor .insertValueIntoArray (executionContext, parentNode, parentField, index, innerNode);
            break;
         }
      }

      UndoManager .shared .endUndo ();

      if (element .hasClass ("selected"))
         require ("../Application/Selection") .add (innerNode);
   }

   addPrototype (id, executionContextId)
   {
      require ("../Controls/AddPrototypePopover");

      let element = $(`#${id}`);

      const executionContext = this .objects .get (executionContextId);

      if (element .is ("#outline-editor"))
      {
         element = element .find (".scene-graph > div > ul > .externprotos, .scene-graph > div > ul > .protos, .scene-graph > div > ul > .root-nodes, .scene-graph > div > ul > .empty-scene") .first ();
      }

      if (element .is (".externprotos, .externproto"))
         element .addPrototypePopover (executionContext, "externproto");
      else if (element .is (".protos, .proto"))
         element .addPrototypePopover (executionContext, "proto");
      else
         element .addPrototypePopover (executionContext);
   }

   editPrototype (id, executionContextId, protoNodeId)
   {
      require ("../Controls/EditNodePopover");

      const
         element   = $(`#${id}`),
         protoNode = this .objects .get (protoNodeId);

      element .find ("> .item") .editNodePopover (protoNode);
   }

   deletePrototype (id, executionContextId, protoNodeId, used, availableId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         protoNode        = this .objects .get (protoNodeId);

      if (protoNode .isExternProto)
      {
         UndoManager .shared .beginUndo (_("Remove Extern Prototype Declaration »%s«"), protoNode .getName ());
         Editor .removeExternProtoDeclaration (executionContext, protoNode .getName ());
      }
      else
      {
         UndoManager .shared .beginUndo (_("Remove Prototype Declaration »%s«"), protoNode .getName ());
         Editor .removeProtoDeclaration (executionContext, protoNode .getName ());
      }

      if (used)
         Editor .replaceProtoNodes (executionContext, protoNode, this .objects .get (availableId));

      UndoManager .shared .endUndo ();
   }

   async turnIntoExternPrototype (id, executionContextId, protoNodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         proto            = this .objects .get (protoNodeId),
         defaultDirectory = $.try (() => path .dirname (url .fileURLToPath (executionContext .getWorldURL ()))),
         desktop          = await electron .ipcRenderer .invoke ("path", "desktop"),
         defaultPath      = path .join (defaultDirectory ?? desktop, `${proto .getName ()}.x3d`),
         response         = await electron .ipcRenderer .invoke ("file-path", { type: "save", defaultPath });

      if (response .canceled)
         return;

      await Editor .turnIntoExternProto (executionContext, proto, response .filePath);
   }

   async turnIntoPrototype (id, executionContextId, protoNodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         externproto      = this .objects .get (protoNodeId);

      await Editor .turnIntoPrototype (executionContext, externproto);
   }

   addInstance (id, executionContextId, protoNodeId)
   {
      const
         executionContext = this .objects .get (executionContextId),
         protoNode        = this .objects .get (protoNodeId),
         instance         = executionContext .createProto (protoNode .getName ());

      UndoManager .shared .beginUndo (_("Add Instance of Type »%s«"), protoNode .getName ());

      Editor .appendValueToArray (executionContext, executionContext, executionContext .rootNodes, instance);

      UndoManager .shared .endUndo ();
   }

   activateLayer (event)
   {
      event .preventDefault ();
      event .stopImmediatePropagation ();

      const
         target    = $(event .target),
         element   = target .closest (".node, .imported-node, .exported-node", this .sceneGraph),
         layerNode = this .getNode (element),
         layerSet  = this .browser .getWorld () .getLayerSet (),
         index     = layerSet ._layers .findIndex (node => node ?.getValue () .valueOf () === layerNode);

      if (index < 0)
         return;

      if (layerSet ._activeLayer .getValue () === index + 1)
         Editor .setFieldValue (this .browser .currentScene, layerSet, layerSet ._activeLayer, -1);
      else
         Editor .setFieldValue (this .browser .currentScene, layerSet, layerSet ._activeLayer, index + 1);
   }

   playNode (event)
   {
      const
         target  = $(event .target),
         element = target .closest (".node, .imported-node, .exported-node", this .sceneGraph),
         node    = this .getNode (element);

      event .preventDefault ();
      event .stopImmediatePropagation ();

      if (node ._isActive .getValue ())
      {
         if (node ._isPaused .getValue ())
            Editor .setFieldValue (this .browser .currentScene, node, node ._resumeTime, Date .now () / 1000);
         else
            Editor .setFieldValue (this .browser .currentScene, node, node ._pauseTime, Date .now () / 1000);
      }
      else
      {
         node ._evenLive = true;

         Editor .setFieldValue (this .browser .currentScene, node, node ._startTime, Date .now () / 1000);
      }
   }

   stopNode (event)
   {
      const
         target  = $(event .target),
         element = target .closest (".node, .imported-node, .exported-node", this .sceneGraph),
         node    = this .getNode (element);

      event .preventDefault ();
      event .stopImmediatePropagation ();

      node ._evenLive = false;

      Editor .setFieldValue (this .browser .currentScene, node, node ._stopTime, Date .now () / 1000);
   }

   loopNode (event)
   {
      const
         target  = $(event .target),
         element = target .closest (".node, .imported-node, .exported-node", this .sceneGraph),
         node    = this .getNode (element);

      event .preventDefault ();
      event .stopImmediatePropagation ();

      Editor .setFieldValue (this .browser .currentScene, node, node ._loop, !node ._loop .getValue ());

      if (node ._loop .getValue () && node ._startTime .getValue () >= node ._stopTime .getValue ())
         node ._evenLive = true;
   }

   reverseNode (event)
   {
      const
         target  = $(event .target),
         element = target .closest (".node, .imported-node, .exported-node", this .sceneGraph),
         node    = this .getNode (element);

      event .preventDefault ();
      event .stopImmediatePropagation ();

      Editor .setFieldValue (this .browser .currentScene, node, node ._reverse, !node ._reverse .getValue ());
   }

   addBooleanField (button)
   {
      const
         element = button .closest (".field"),
         node    = this .getNode (element),
         field   = this .getField (element);

      if (field .getAccessType () === X3D .X3DConstants .outputOnly)
         return;

      button .addClass ("pointer") .on ("click", event =>
      {
         event .preventDefault ();
         event .stopImmediatePropagation ();

         Editor .setFieldValue (node .getExecutionContext (), node, field, !field .getValue ());
      });
   }

   addColorField (button)
   {
      //https://seballot.github.io/spectrum/#skinning-nonInput
      require ("spectrum-colorpicker2");

      const
         element = button .closest (".field"),
         node    = this .getNode (element),
         field   = this .getField (element);

      if (field .getAccessType () === X3D .X3DConstants .outputOnly)
         return;

      button .addClass ("pointer") .spectrum ({
         type: "color",
         showAlpha: field .getType () === X3D .X3DConstants .SFColorRGBA,
         showInitial: true,
         showInput: false,
         preferredFormat: "name",
         showButtons: false,
         allowEmpty: false,
      })
      .on ("beforeShow.spectrum", (event) =>
      {
         button .spectrum ("set", this .getColorFromField (node, this .linearToSRGB (node, field), "SRGB"));
      })
      .on("move.spectrum", (event, tinyColor) =>
      {
         const
            rgb   = tinyColor .toRgb (),
            value = field .copy ();

         value .r = rgb .r / 255;
         value .g = rgb .g / 255;
         value .b = rgb .b / 255;

         if (value .getType () === X3D .X3DConstants .SFColorRGBA)
            value .a = rgb .a;

         Editor .setFieldValue (node .getExecutionContext (), node, field, this .sRGBToLinear (node, value));
      })
      .on ("dragstart.spectrum", (event, tinyColor) =>
      {
         if (node .getDisplayName ())
            UndoManager .shared .beginUndo (_("Change Field »%s« of Node %s »%s«"), field .getName (), node .getTypeName (), node .getDisplayName ());
         else
            UndoManager .shared .beginUndo (_("Change Field »%s« of Node %s"), field .getName (), node .getTypeName ());
      })
      .on ("dragstop.spectrum", (event, tinyColor) =>
      {
         UndoManager .shared .endUndo ();
      });
   }

   removeColorField (button)
   {
      button .spectrum ?.("destroy");
   }

   addTimeField (button)
   {
      const
         element  = button .closest (".field"),
         node     = this .getNode (element),
         field    = this .getField (element);

      if (field .getAccessType () === X3D .X3DConstants .outputOnly)
         return;

      button .addClass ("pointer") .on ("click", event =>
      {
         event .preventDefault ();
         event .stopImmediatePropagation ();

         Editor .setFieldValue (node .getExecutionContext (), node, field, Date .now () / 1000);
      });
   }

   addUrlField (button)
   {
      const
         element  = button .closest (".field, .special"),
         node     = this .getNode (element),
         field    = this .getField (element);

      button .addClass ("pointer") .on ("click", async event =>
      {
         event .preventDefault ();
         event .stopImmediatePropagation ();

         switch (node .getTypeName ())
         {
            case "X3DExternProtoDeclaration":
            case "Inline":
            {
               var filters = undefined;
               break;
            }
            default:
            {
               var filters = [
                  { name: _("All Files"), extensions: ["*"] },
               ];

               break;
            }
         }

         const
            defaultPath = $.try (() => path .dirname (url .fileURLToPath (node .getExecutionContext () .getWorldURL ()))),
            response    = await electron .ipcRenderer .invoke ("file-path", { type: "open", filters, defaultPath });

         if (response .canceled)
            return;

         const value = field .copy ();

         for (const filePath of response .filePaths .reverse ())
            value .unshift (Editor .relativePath (node .getExecutionContext (), filePath));

         Editor .setFieldValue (node .getExecutionContext (), node, field, value);
      });
   }

   /*
    * Change field value.
    */

   onFieldEdited (input, node, field)
   {
      try
      {
         this .beginUndoSetFieldValue (node, field);

         if (field .getType () === X3D .X3DConstants .SFString)
            Editor .setFieldValue (node .getExecutionContext (), node, field, input .val ());
         else
            Editor .setFieldFromString (node .getExecutionContext (), node, field, input .val ());
      }
      catch
      {
         electron .shell .beep ();
         input .highlight ();
      }
      finally
      {
         this .endUndoSetFieldValue (node, field);
      }
   }

   beginUndoSetFieldValue (node, field)
   {
      const toolNode = node .getTool ?.();

      if (!toolNode ?.tool ?.selected)
         return;

      if (!toolNode ?.tool ?.undo)
         return;

      if (node .getDisplayName ())
         UndoManager .shared .beginUndo (_("Change Field »%s« of Node %s »%s«"), field .getName (), node .getTypeName (), node .getDisplayName ());
      else
         UndoManager .shared .beginUndo (_("Change Field »%s« of Node %s"), field .getName (), node .getTypeName ());

      switch (node .getTypeName ())
      {
         case "Arc2D":
         case "ArcClose2D":
         case "Circle2D":
         case "Rectangle2D":
         case "Box":
         case "Cone":
         case "Cylinder":
         case "Sphere":
         {
            toolNode .getTransformTool () .tool .getValue () .getField ("active") .setValue (true);
            break;
         }
         case "Disk2D":
         {
            if (field .getName () === "innerRadius")
            {
               toolNode .tool .group = `${node .getTypeName ()}.innerRadius`;
               toolNode .getInnerRadiusTransformTool () .tool .getValue () .getField ("active") .setValue (true);
            }

            if (field .getName () === "outerRadius")
            {
               toolNode .tool .group = `${node .getTypeName ()}.outerRadius`;
               toolNode .getOuterRadiusTransformTool () .tool .getValue () .getField ("active") .setValue (true);
            }

            break;
         }
         default:
         {
            if (toolNode .tool .group !== "Transform")
               break;

            const innerTool = toolNode .tool .transformTool ?.getValue () .getTool ();

            if (innerTool)
               innerTool .tool .getValue () .getField ("active") .setValue (true);
            else
               toolNode .tool .getValue () .getField ("active") .setValue (true);

            break;
         }
      }

      toolNode .handleUndo (new X3D .SFBool (true));
   }

   #endUndoSetFieldValueSymbol = Symbol ();

   endUndoSetFieldValue (node, field)
   {
      const toolNode = node .getTool ?.();

      if (!toolNode ?.tool ?.selected)
         return;

      if (!toolNode ?.tool ?.undo)
         return;

      switch (node .getTypeName ())
      {
         case "Arc2D":
         case "ArcClose2D":
         case "Circle2D":
         case "Rectangle2D":
         case "Box":
         case "Cone":
         case "Cylinder":
         case "Sphere":
         {
            this .browser .finishEvents () .addFieldCallback (this .#endUndoSetFieldValueSymbol, () =>
            {
               this .browser .finishEvents () .removeFieldCallback (this .#endUndoSetFieldValueSymbol);

               toolNode .getTransformTool () .transformGroups ();
               toolNode .handleUndo (new X3D .SFBool ());
               toolNode .getTransformTool () .tool .getValue () .getField ("active") .setValue (false);

               UndoManager .shared .endUndo ();
            });

            break;
         }
         case "Disk2D":
         {
            this .browser .finishEvents () .addFieldCallback (this .#endUndoSetFieldValueSymbol, () =>
            {
               this .browser .finishEvents () .removeFieldCallback (this .#endUndoSetFieldValueSymbol);

               if (field .getName () === "innerRadius")
                  toolNode .getInnerRadiusTransformTool () .transformGroups ();

               if (field .getName () === "outerRadius")
                  toolNode .getOuterRadiusTransformTool () .transformGroups ();

               toolNode .handleUndo (new X3D .SFBool ());

               if (field .getName () === "innerRadius")
                  toolNode .getInnerRadiusTransformTool () .tool .getValue () .getField ("active") .setValue (false);

               if (field .getName () === "outerRadius")
                  toolNode .getOuterRadiusTransformTool () .tool .getValue () .getField ("active") .setValue (false);

               UndoManager .shared .endUndo ();
            });

            break;
         }
         default:
         {
            if (toolNode .tool .group !== "Transform")
               break;

            const innerTool = toolNode .tool .transformTool ?.getValue () .getTool ();

            if (innerTool)
            {
               // Sound, X3DEnvironmentalSensorNode, ...

               this .browser .finishEvents () .addFieldCallback (this .#endUndoSetFieldValueSymbol, () =>
               {
                  this .browser .finishEvents () .removeFieldCallback (this .#endUndoSetFieldValueSymbol);

                  innerTool .transformGroups ();
                  toolNode .handleUndo (new X3D .SFBool ());
                  innerTool .tool .getValue () .getField ("active") .setValue (false);

                  UndoManager .shared .endUndo ();
               });
            }
            else
            {
               // TransformTool

               toolNode .transformGroups ();
               toolNode .handleUndo (new X3D .SFBool ());
               toolNode .tool .getValue () .getField ("active") .setValue (true);

               UndoManager .shared .endUndo ();
            }

            break;
         }
      }
   }

   onArrayFieldEdited (textarea, node, field)
   {
      try
      {
         Editor .setFieldFromString (node .getExecutionContext (), node, field, textarea .val ());
      }
      catch
      {
         electron .shell .beep ();
         textarea .highlight ();
      }
   }

   /*
    *  Routing
    */

   clearConnectors ()
   {
      if (!this .connector)
         return;

      this .sceneGraph .find (".field .access-type img.active.activated")
         .removeClass ("activated");

      delete this .connector;
   }

   hoverInConnector (type, event)
   {
      // Hover in connector.

      const
         element          = $(event .currentTarget) .closest (".field", this .sceneGraph),
         field            = this .getField (element),
         sceneElement     = element .closest (".scene"),
         executionContext = this .getNode (sceneElement);

      if (!this .isEditable (element .parent ()))
         return;

      if (this .connector)
      {
         if (this .connector .type === type)
            return;

         if (this .connector .executionContext !== executionContext)
            return;

         if (this .connector .field .getType () !== field .getType ())
            return;
      }

      element .find ("> .item .access-type img.active." + type)
         .addClass ("activated");
   }

   hoverOutConnector (type, event)
   {
      // Hover out connector.

      const
         element = $(event .currentTarget) .closest (".field", this .sceneGraph),
         field   = this .getField (element);

      if (!this .isEditable (element .parent ()))
         return;

      if (this .connector)
      {
         if (this .connector .type === type)
         {
            if (this .connector .field === field)
               return;
         }
      }

      element .find ("> .item .access-type img.active." + type)
         .removeClass ("activated");
   }

   hoverInSingleConnector (type, event)
   {
      const element = $(event .currentTarget) .closest (".route", this .sceneGraph);

      if (!this .isEditable (element .parent ()))
         return;

      element .find (".access-type img")
         .addClass ("activated");
   }

   hoverOutSingleConnector (type, event)
   {
      const element = $(event .currentTarget) .closest (".route", this .sceneGraph);

      if (!this .isEditable (element .parent ()))
         return;

      element .find (".access-type img")
         .removeClass ("activated");
   }

   selectConnector (type, event)
   {
      // Click on connector.

      const
         element = $(event .currentTarget) .closest (".field", this .sceneGraph),
         node    = this .getNode (element),
         field   = this .getField (element);

      event .preventDefault ();
      event .stopImmediatePropagation ();

      if (!this .isEditable (element .parent ()))
         return;

      if (event .ctrlKey || event .metaKey)
      {
         switch (type)
         {
            case "input":
            {
               const routes = field .getInputRoutes ();

               switch (routes .size)
               {
                  case 0:
                  {
                     break;
                  }
                  case 1:
                  {
                     for (const route of routes)
                     {
                        // Delete route.

                        Editor .deleteRoute (route .getExecutionContext (), route .sourceNode, route .sourceField, route .destinationNode, route .destinationField);
                     }

                     break;
                  }
                  default:
                  {
                     element .data ("full-expanded", true);
                     element .jstree ("open_node", element);
                     break;
                  }
               }

               break;
            }
            case "output":
            {
               const routes = field .getOutputRoutes ();

               switch (routes .size)
               {
                  case 0:
                  {
                     break;
                  }
                  case 1:
                  {
                     for (const route of routes)
                     {
                        // Delete route.

                        Editor .deleteRoute (route .getExecutionContext (), route .sourceNode, route .sourceField, route .destinationNode, route .destinationField);
                     }

                     break;
                  }
                  default:
                  {
                     element .data ("full-expanded", true);
                     element .jstree ("open_node", element);
                     break;
                  }
               }

               break;
            }
         }
      }
      else
      {
         const
            sceneElement     = element .closest (".scene", this .sceneGraph),
            executionContext = this .getNode (sceneElement);

         switch (type)
         {
            case "input":
            {
               if (this .connector)
               {
                  if (this .connector .type === type)
                     break;

                  if (this .connector .executionContext !== executionContext)
                     break;

                  if (this .connector .field .getType () !== field .getType ())
                     break;

                  if (this .connector .node .getField (this .connector .field .getName ()) .getFieldInterests () .has (node .getField (field .getName ())))
                     break;

                  // Add route.

                  Editor .addRoute (executionContext, this .connector .node, this .connector .field .getName (), node, field .getName ());

                  if (event .shiftKey)
                     break;

                  this .connector .element .find (".access-type img.active.output.activated")
                     .removeClass ("activated");

                  delete this .connector;
               }
               else
               {
                  this .connector = { type, executionContext, node, field, element };
               }

               break;
            }
            case "output":
            {
               if (this .connector)
               {
                  if (this .connector .type === type)
                     break;

                  if (this .connector .executionContext !== executionContext)
                     break;

                  if (this .connector .field .getType () !== field .getType ())
                     break;

                  if (node .getField (field .getName ()) .getFieldInterests () .has (this .connector .node .getField (this .connector .field .getName ())))
                     break;

                  // Add route.

                  Editor .addRoute (executionContext, node, field .getName (), this .connector .node, this .connector .field .getName ());

                  if (event .shiftKey)
                     break;

                  this .connector .element .find (".access-type img.active.input.activated")
                     .removeClass ("activated");

                  delete this .connector;
               }
               else
               {
                  this .connector = { type, executionContext, node, field, element };
               }

               break;
            }
         }
      }
   }

   selectSingleConnector (type, event)
   {
      // Click on connector.

      const
         element = $(event .currentTarget) .closest (".route", this .sceneGraph),
         field   = this .getField (element);

      event .preventDefault ();
      event .stopImmediatePropagation ();

      if (!this .isEditable (element .parent ()))
         return;

      if (!(event .ctrlKey || event .metaKey))
         return;

      element .hide ();

      switch (type)
      {
         case "input":
         {
            const route = this .getRoute (element, field .getInputRoutes ());

            Editor .deleteRoute (route .getExecutionContext (), route .sourceNode, route .sourceField, route .destinationNode, route .destinationField);
            break;
         }
         case "output":
         {
            const route = this .getRoute (element, field .getOutputRoutes ());

            Editor .deleteRoute (route .getExecutionContext (), route .sourceNode, route .sourceField, route .destinationNode, route .destinationField);
            break;
         }
      }
   }

   /*
    *  Drag & Drop
    */

   onDragStartExternProto (event)
   {
      const
         element   = $(event .target) .closest (".externproto", this .sceneGraph),
         selected  = this .sceneGraph .find (".externproto.manually"),
         selection = selected .filter (element) .length ? selected : element,
         ids       = selection .map (function () { return this .id; }) .get ();

      this .selectPrimaryElement (element);

      event .originalEvent .dataTransfer .setData ("sunrize/externproto", ids .join (","));
   }

   onDragStartProto (event)
   {
      const
         element   = $(event .target) .closest (".proto", this .sceneGraph),
         selected  = this .sceneGraph .find (".proto.manually"),
         selection = selected .filter (element) .length ? selected : element,
         ids       = selection .map (function () { return this .id; }) .get ();

      this .selectPrimaryElement (element);

      event .originalEvent .dataTransfer .setData ("sunrize/proto", ids .join (","));
   }

   onDragStartNode (event)
   {
      const
         element   = $(event .target) .closest (".node, .imported-node", this .sceneGraph),
         selected  = this .sceneGraph .find (".node.manually, .imported-node.manually"),
         selection = selected .filter (element) .length ? selected : element,
         ids       = selection .map (function () { return this .id; }) .get ();

      this .selectPrimaryElement (element);

      event .originalEvent .dataTransfer .setData ("sunrize/nodes", ids .join (","));
   }

   onDragStartField (event)
   {
      const
         element = $(event .target) .closest (".field", this .sceneGraph),
         node    = this .getNode (element),
         field   = this .getField (element);

      if (node .canUserDefinedFields () && node .getUserDefinedFields () .has (field .getName ()))
      {
         this .selectPrimaryElement (element);

         event .originalEvent .dataTransfer .setData ("sunrize/field", element .attr ("id"));
      }
      else
      {
         event .preventDefault ();
      }
   }

   onDragStartImportedNode (event)
   {
      this .onDragStartNode (event);
   }

   onDragEnter (event)
   {
      event .preventDefault ();
      event .stopPropagation ();

      event .originalEvent .dataTransfer .dropEffect = "none";

      // Show drop indicator.

      const destinationElement = $(event .target) .closest ("li, .scene", this .sceneGraph)
         .removeClass (["drag-before", "drag-into", "drag-after"]);

      if (this .isEditable (destinationElement))
      {
         if (event .originalEvent .dataTransfer .types .includes ("sunrize/externproto"))
         {
            const
               sourceElement                      = this .sceneGraph .find (".primary"),
               sourceExecutionContextElement      = sourceElement .closest (".scene", this .sceneGraph),
               destinationExecutionContextElement = destinationElement .closest (".scene", this .sceneGraph),
               sourceExecutionContext             = this .getNode (sourceExecutionContextElement),
               destinationExecutionContext        = this .getNode (destinationExecutionContextElement);

            if (sourceExecutionContext === destinationExecutionContext)
            {
               if (event .altKey)
                  event .originalEvent .dataTransfer .dropEffect = "copy";
               else
                  event .originalEvent .dataTransfer .dropEffect = "move";
            }
            else
            {
               event .originalEvent .dataTransfer .dropEffect = "copy";
            }

            if (destinationElement .is (".scene-graph"))
            {
               destinationElement .addClass ("drag-after");
            }
            else if (destinationElement .is (".scene, .externprotos"))
            {
               destinationElement .addClass ("drag-into");
            }
            else if (destinationElement .is (".externproto"))
            {
               const
                  item = destinationElement .find ("> .item"),
                  y    = event .pageY - destinationElement .offset () .top;

               if (y < item .height () * 0.5)
               {
                  destinationElement .data ("drag-type", "drag-before");
               }
               else if (y > destinationElement .height () - item .height () * 0.5)
               {
                  destinationElement .data ("drag-type", "drag-after");
               }
               else
               {
                  destinationElement .data ("drag-type", "");
                  event .originalEvent .dataTransfer .dropEffect = "none";
               }

               item .addClass (destinationElement .data ("drag-type"));
            }
            else
            {
               event .originalEvent .dataTransfer .dropEffect = "none";
            }
         }
         else if (event .originalEvent .dataTransfer .types .includes ("sunrize/proto"))
         {
            const
               sourceElement                      = this .sceneGraph .find (".primary"),
               sourceExecutionContextElement      = sourceElement .closest (".scene", this .sceneGraph),
               destinationExecutionContextElement = destinationElement .closest (".scene", this .sceneGraph),
               sourceExecutionContext             = this .getNode (sourceExecutionContextElement),
               destinationExecutionContext        = this .getNode (destinationExecutionContextElement);

            if (sourceExecutionContext === destinationExecutionContext)
            {
               if (event .altKey)
               {
                  event .originalEvent .dataTransfer .dropEffect = "copy";
               }
               else
               {
                  const
                     sourceIndex       = parseInt (sourceElement .attr ("index")),
                     destinationIndex  = destinationElement .hasClass ("proto") ? parseInt (destinationElement .attr ("index")) : destinationExecutionContext .protos .length,
                     sourceProto       = this .getNode (sourceElement),
                     destinationProtos = destinationExecutionContext .protos;

                  event .originalEvent .dataTransfer .dropEffect = "move";

                  if (sourceIndex == destinationIndex || sourceIndex + 1 == destinationIndex)
                  {
                     ;
                  }
                  else if (sourceIndex < destinationIndex)
                  {
                     for (let i = sourceIndex + 1; i < destinationIndex; ++ i)
                     {
                        if (Editor .protoIsUsedInProto (sourceProto, destinationProtos [i]))
                        {
                           event .originalEvent .dataTransfer .dropEffect = "none";
                           break;
                        }
                     }
                  }
                  else if (sourceIndex > destinationIndex)
                  {
                     for (let i = destinationIndex; i < sourceIndex; ++ i)
                     {
                        if (Editor .protoIsUsedInProto (destinationProtos [i], sourceProto))
                        {
                           event .originalEvent .dataTransfer .dropEffect = "none";
                           break;
                        }
                     }
                  }
               }
            }
            else
            {
               event .originalEvent .dataTransfer .dropEffect = "copy";
            }

            if (event .originalEvent .dataTransfer .dropEffect !== "none")
            {
               if (destinationElement .is (".scene-graph"))
               {
                  destinationElement .addClass ("drag-after");
               }
               else if (destinationElement .is (".scene, .protos"))
               {
                  destinationElement .addClass ("drag-into");
               }
               else if (destinationElement .is (".proto"))
               {
                  const
                     item = destinationElement .find ("> .item"),
                     y    = event .pageY - destinationElement .offset () .top;

                  if (y < item .height () * 0.5)
                  {
                     destinationElement .data ("drag-type", "drag-before");
                  }
                  else if (y > destinationElement .height () - item .height () * 0.5)
                  {
                     destinationElement .data ("drag-type", "drag-after");
                  }
                  else
                  {
                     destinationElement .data ("drag-type", "");
                     event .originalEvent .dataTransfer .dropEffect = "none";
                  }

                  item .addClass (destinationElement .data ("drag-type"));
               }
               else
               {
                  event .originalEvent .dataTransfer .dropEffect = "none";
               }
            }
         }
         else if (event .originalEvent .dataTransfer .types .includes ("sunrize/nodes"))
         {
            const
               sourceElement                      = this .sceneGraph .find (".primary"),
               sourceExecutionContextElement      = sourceElement .closest (".scene", this .sceneGraph),
               destinationExecutionContextElement = destinationElement .closest (".scene", this .sceneGraph),
               sourceExecutionContext             = this .getNode (sourceExecutionContextElement),
               destinationExecutionContext        = this .getNode (destinationExecutionContextElement);

            if (sourceExecutionContext !== destinationExecutionContext)
            {
               event .originalEvent .dataTransfer .dropEffect = "copy";
            }
            else
            {
               if (event .altKey)
                  event .originalEvent .dataTransfer .dropEffect = "copy";
               else if (event .ctrlKey)
                  event .originalEvent .dataTransfer .dropEffect = "link";
               else
                  event .originalEvent .dataTransfer .dropEffect = "move";
            }

            if (destinationElement .is (".scene-graph"))
            {
               destinationElement .addClass ("drag-after");
            }
            else if (destinationElement .is (".scene, .root-nodes, .field[type-name*=Node]"))
            {
               destinationElement .addClass ("drag-into");
            }
            else if (destinationElement .is (".node, .imported-node.instance"))
            {
               const
                  item = destinationElement .find ("> .item"),
                  y    = event .pageY - destinationElement .offset () .top;

               if (y < item .height () * 0.25)
               {
                  destinationElement .data ("drag-type", "drag-before");
                  destinationElement .addClass ("drag-before");
               }
               else if (y > destinationElement .height () - item .height () * 0.25)
               {
                  destinationElement .data ("drag-type", "drag-after");
                  destinationElement .addClass ("drag-after");
               }
               else
               {
                  destinationElement .data ("drag-type", "drag-into");
                  destinationElement .addClass ("drag-into");
               }
            }
            else
            {
               event .originalEvent .dataTransfer .dropEffect = "none";
            }
         }
         else if (event .originalEvent .dataTransfer .types .includes ("sunrize/field"))
         {
            if (destinationElement .hasClass ("field"))
            {
               const
                  sourceElement = this .sceneGraph .find (".primary"),
                  sourceNode    = this .getNode (sourceElement);

               const
                  destinationNode  = this .getNode (destinationElement),
                  destinationField = this .getField (destinationElement),
                  userDefined      = destinationNode .getUserDefinedFields () .has (destinationField .getName ());

               if (destinationNode === sourceNode && userDefined)
               {
                  event .originalEvent .dataTransfer .dropEffect = "move";

                  const
                     item = destinationElement .find ("> .item"),
                     y    = event .pageY - destinationElement .offset () .top;

                  if (y < item .height () * 0.5)
                  {
                     destinationElement .data ("drag-type", "drag-before");
                     destinationElement .addClass ("drag-before");
                  }
                  else if (y > destinationElement .height () - item .height () * 0.5)
                  {
                     destinationElement .data ("drag-type", "drag-after");
                     destinationElement .addClass ("drag-after");
                  }
                  else
                  {
                     event .originalEvent .dataTransfer .dropEffect = "none";
                  }
               }
            }
         }
      }

      destinationElement .data ("dropEffect", event .originalEvent .dataTransfer .dropEffect);
   }

   onDragLeave (event)
   {
      event .preventDefault ();
      event .stopPropagation ();

      // Hide drop indicator.

      const element = $(event .target)
         .closest ("li, .scene-graph", this .sceneGraph);

      element .find ("> .item") .addBack ()
         .removeClass (["drag-before", "drag-into", "drag-after"]);
   }

   async onDrop (event)
   {
      // console .log ("onDrop");

      event .preventDefault ();
      event .stopPropagation ();

      if (event .originalEvent .dataTransfer .types .includes ("sunrize/externproto"))
      {
         const
            sourceElementId               = event .originalEvent .dataTransfer .getData ("sunrize/externproto"),
            sourceElement                 = $("#" + sourceElementId),
            sourceExecutionContextElement = sourceElement .closest (".scene", this .sceneGraph),
            sourceExecutionContext        = this .getNode (sourceExecutionContextElement),
            sourceIndex                   = parseInt (sourceElement .attr ("index"));

         let sourceExternProto = this .getNode (sourceElement);

         const
            destinationElement                 = $(event .target) .closest (".externproto, .externprotos, .scene", this .sceneGraph),
            destinationExecutionContextElement = destinationElement .closest (".scene", this .sceneGraph),
            destinationExecutionContext        = this .getNode (destinationExecutionContextElement);

         let destinationIndex = destinationElement .hasClass ("externproto") ? parseInt (destinationElement .attr ("index")) : destinationExecutionContext .externprotos .length;

         if (destinationElement .hasClass ("externproto") && destinationElement .data ("drag-type") ==="drag-after")
            ++ destinationIndex;

         switch (destinationElement .data ("dropEffect"))
         {
            case "copy":
            {
               UndoManager .shared .beginUndo (_("Copy as Extern Proto »%s«"), sourceExternProto .getName ());

               await Editor .importX3D (destinationExecutionContext, await Editor .exportX3D (sourceExecutionContext, [sourceExternProto]));

               const
                  externprotos = Array .from (destinationExecutionContext .externprotos),
                  externproto  = externprotos .pop ();

               externprotos .splice (destinationIndex, 0, externproto);

               Editor .setExternProtoDeclarations (destinationExecutionContext, externprotos);

               if (Editor .isParentContext (sourceExecutionContext, destinationExecutionContext))
               {
                  if (!destinationExecutionContext .protos .get (externproto .getName ()))
                  {
                     const available = Editor .getNextAvailableProtoNode (destinationExecutionContext, externproto);

                     Editor .replaceProtoNodes (destinationExecutionContext, available, externproto);
                  }
               }

               UndoManager .shared .endUndo ();
               break;
            }
            case "move":
            {
               if (sourceExecutionContext !== destinationExecutionContext)
                  break;

               if (sourceIndex === destinationIndex || sourceIndex + 1 === destinationIndex)
                  break;

               UndoManager .shared .beginUndo (_("Move Extern Proto »%s«"), sourceExternProto .getName ());

               const externprotos = Array .from (destinationExecutionContext .externprotos);

               if (sourceIndex < destinationIndex)
                  -- destinationIndex;

               externprotos .splice (sourceIndex, 1);
               externprotos .splice (destinationIndex, 0, sourceExternProto);

               Editor .setExternProtoDeclarations (destinationExecutionContext, externprotos);
               UndoManager .shared .endUndo ();
               break;
            }
         }
      }
      else if (event .originalEvent .dataTransfer .types .includes ("sunrize/proto"))
      {
         const
            sourceElementId               = event .originalEvent .dataTransfer .getData ("sunrize/proto"),
            sourceElement                 = $("#" + sourceElementId),
            sourceExecutionContextElement = sourceElement .closest (".scene", this .sceneGraph),
            sourceExecutionContext        = this .getNode (sourceExecutionContextElement),
            sourceIndex                   = parseInt (sourceElement .attr ("index"));

         let sourceProto = this .getNode (sourceElement);

         const
            destinationElement                 = $(event .target) .closest (".proto, .protos, .scene", this .sceneGraph),
            destinationExecutionContextElement = destinationElement .closest (".scene", this .sceneGraph),
            destinationExecutionContext        = this .getNode (destinationExecutionContextElement);

         let destinationIndex = destinationElement .hasClass ("proto") ? parseInt (destinationElement .attr ("index")) : destinationExecutionContext .protos .length;

         if (destinationElement .hasClass ("proto") && destinationElement .data ("drag-type") ==="drag-after")
            ++ destinationIndex;

         switch (destinationElement .data ("dropEffect"))
         {
            case "copy":
            {
               UndoManager .shared .beginUndo (_("Copy Prototype »%s«"), sourceProto .getName ());

               await Editor .importX3D (destinationExecutionContext, await Editor .exportX3D (sourceExecutionContext, [sourceProto]));

               const
                  protos = Array .from (destinationExecutionContext .protos),
                  proto  = protos .pop ();

               protos .splice (destinationIndex, 0, proto);

               Editor .setProtoDeclarations (destinationExecutionContext, protos);

               if (Editor .isParentContext (sourceExecutionContext, destinationExecutionContext))
               {
                  const available = Editor .getNextAvailableProtoNode (destinationExecutionContext, proto);

                  Editor .replaceProtoNodes (destinationExecutionContext, available, proto);
               }

               UndoManager .shared .endUndo ();
               break;
            }
            case "move":
            {
               if (sourceExecutionContext !== destinationExecutionContext)
                  break;

               if (sourceIndex === destinationIndex || sourceIndex + 1 === destinationIndex)
                  break;

               UndoManager .shared .beginUndo (_("Move Prototype »%s«"), sourceProto .getName ());

               const protos = Array .from (destinationExecutionContext .protos);

               if (sourceIndex < destinationIndex)
                  -- destinationIndex;

               protos .splice (sourceIndex, 1);
               protos .splice (destinationIndex, 0, sourceProto);

               Editor .setProtoDeclarations (destinationExecutionContext, protos);
               UndoManager .shared .endUndo ();
               break;
            }
         }
      }
      else if (event .originalEvent .dataTransfer .types .includes ("sunrize/nodes"))
      {
         const sourceElementsIds = event .originalEvent .dataTransfer .getData ("sunrize/nodes") .split (",");

         const
            destinationElement                 = $(event .target) .closest ("li, .scene", this .sceneGraph),
            destinationParentFieldElement      = destinationElement .closest (".field, .scene", this .sceneGraph),
            destinationParentNodeElement       = destinationParentFieldElement .closest (".node, .proto, .scene", this .sceneGraph),
            destinationExecutionContextElement = destinationElement .closest (".scene", this .sceneGraph),
            destinationExecutionContext        = this .getNode (destinationExecutionContextElement);

         let
            destinationParentNode  = this .getNode (destinationParentNodeElement),
            destinationParentField = destinationParentFieldElement .hasClass ("scene") ? destinationParentNode .rootNodes : this .getField (destinationParentFieldElement),
            destinationIndex       = parseInt (destinationElement .attr ("index"));

         if (destinationElement .hasClass ("node") && destinationElement .data ("drag-type") === "drag-after")
            ++ destinationIndex;

         if (destinationElement .attr ("node-id") !== "NULL")
         {
            if (destinationElement .hasClass ("node") && destinationElement .data ("drag-type") === "drag-into")
            {
               destinationParentNode = this .getNode (destinationElement);
            }
         }

         // Begin undo.

         if (sourceElementsIds .length === 1)
         {
            const
               sourceElement = $("#" + sourceElementsIds [0]),
               sourceNode    = this .getNode (sourceElement) ?.getTool () ?? this .getNode (sourceElement);

            if (sourceNode)
            {
               UndoManager .shared .beginUndo (this .getUndoDescriptionForNode (destinationElement .data ("dropEffect"), sourceNode, sourceElement), sourceNode .getTypeName (), sourceNode .getDisplayName ());
            }
            else
            {
               UndoManager .shared .beginUndo (this .getUndoDescriptionForNode (destinationElement .data ("dropEffect"), sourceNode, sourceElement), "NULL");
            }
         }
         else
         {
            UndoManager .shared .beginUndo (this .getUndoDescriptionForNode (destinationElement .data ("dropEffect"), sourceElementsIds), sourceElementsIds .length);
         }

         // Copy source nodes if needed.

         const sourceNodes = [ ];

         for (const sourceElementId of sourceElementsIds)
         {
            const
               sourceElement                 = $("#" + sourceElementId),
               sourceNode                    = this .getNode (sourceElement) ?.getTool () ?? this .getNode (sourceElement),
               sourceExecutionContextElement = sourceElement .closest (".scene", this .sceneGraph),
               sourceExecutionContext        = this .getNode (sourceExecutionContextElement);

            if (destinationElement .data ("dropEffect") === "copy" || sourceExecutionContext !== destinationExecutionContext)
            {
               sourceNodes .push (sourceNode);
            }
         }

         const copiedNodes = sourceNodes .length
            ? await Editor .importX3D (destinationExecutionContext, await Editor .exportX3D (this .executionContext, sourceNodes, { importedNodes: true }))
            : [ ];

         if (copiedNodes .length)
            destinationExecutionContext .rootNodes .length -= copiedNodes .length;

         // Move, copy, link nodes.

         const sourceIndexOffsets = new Map ();

         for (const sourceElementId of sourceElementsIds)
         {
            const
               sourceElement                 = $("#" + sourceElementId),
               sourceParentFieldElement      = sourceElement .closest (".field, .scene, .imported-nodes", this .sceneGraph),
               sourceParentNodeElement       = sourceParentFieldElement .closest (".node, .proto, .scene, .imported-nodes", this .sceneGraph),
               sourceParentNode              = this .getNode (sourceParentNodeElement),
               sourceParentField             = sourceParentFieldElement .hasClass ("scene") ? sourceParentNode .rootNodes : this .getField (sourceParentFieldElement),
               sourceExecutionContextElement = sourceElement .closest (".scene", this .sceneGraph),
               sourceExecutionContext        = this .getNode (sourceExecutionContextElement);

            let
               sourceNode  = this .getNode (sourceElement) ?.getTool () ?? this .getNode (sourceElement),
               sourceIndex = parseInt (sourceElement .attr ("index"));

            if (destinationElement .attr ("node-id") !== "NULL")
            {
               if (destinationElement .hasClass ("node") && destinationElement .data ("drag-type") === "drag-into")
               {
                  if (destinationParentNode === sourceNode)
                     continue;

                  const containerField = $.try (() => sourceNode .getInnerNode () .getContainerField ())
                     ?? sourceNode ?.getContainerField ();

                  if (containerField)
                     destinationParentField = $.try (() => destinationParentNode .getField (containerField));

                  if (!destinationParentField)
                  {
                     for (const field of destinationParentNode .getFields () .toReversed ())
                     {
                        if (!field .isInitializable ())
                           continue;

                        if (field .getType () !== X3D .X3DConstants .SFNode && field .getType () !== X3D .X3DConstants .MFNode)
                           continue;

                        destinationParentField = field;
                        break;
                     }
                  }
               }
            }

            // Adjust source index.

            if (sourceIndexOffsets .has (sourceParentField))
            {
               if (sourceParentField !== destinationParentField || destinationIndex > sourceIndex || isNaN (destinationIndex))
                  sourceIndexOffsets .set (sourceParentField, sourceIndexOffsets .get (sourceParentField) - 1);
            }
            else
            {
               sourceIndexOffsets .set (sourceParentField, 0);
            }

            sourceIndex += sourceIndexOffsets .get (sourceParentField);

            // If source equal destination, continue.

            if (sourceParentField === destinationParentField && (sourceIndex === destinationIndex || sourceIndex + 1 === destinationIndex || isNaN (sourceIndex) && isNaN (destinationIndex)) && destinationElement .data ("dropEffect") === "move")
            {
               continue;
            }

            // Remove source node.

            if (destinationElement .data ("dropEffect") === "move" && !sourceParentNodeElement .is (".imported-nodes"))
            {
               switch (sourceParentField .getType ())
               {
                  case X3D .X3DConstants .SFNode:
                  {
                     Editor .setFieldValue (sourceExecutionContext, sourceParentNode, sourceParentField, null);
                     break;
                  }
                  case X3D .X3DConstants .MFNode:
                  {
                     if (sourceParentField === destinationParentField && destinationIndex >= sourceIndex)
                        -- destinationIndex;

                     Editor .removeValueFromArray (sourceExecutionContext, sourceParentNode, sourceParentField, sourceIndex);
                     break;
                  }
               }
            }

            // Copy source node if needed.

            if (destinationElement .data ("dropEffect") === "copy" || sourceExecutionContext !== destinationExecutionContext)
            {
               sourceNode = copiedNodes .shift ();
            }

            // Adjust matrix.

            if (destinationElement .data ("dropEffect") ?.match (/copy|move/))
            {
               if (!(sourceNode instanceof X3D .X3DImportedNodeInstance))
               {
                  if (sourceNode ?.getType () .some (type => this .transformLikeNodes .has (type)))
                  {
                     const
                        sourceModelMatrix      = this .getModelMatrix (sourceElement),
                        destinationModelMatrix = this .getModelMatrix (destinationParentNodeElement);

                     destinationModelMatrix .inverse () .multLeft (sourceModelMatrix);
                     Editor .setMatrixWithCenter (sourceNode, destinationModelMatrix);
                  }
               }
            }

            // Insert source node.

            switch (destinationParentField .getType ())
            {
               case X3D .X3DConstants .SFNode:
               {
                  Editor .setFieldValue (destinationExecutionContext, destinationParentNode, destinationParentField, sourceNode);
                  break;
               }
               case X3D .X3DConstants .MFNode:
               {
                  Editor .insertValueIntoArray (destinationExecutionContext, destinationParentNode, destinationParentField, isNaN (destinationIndex) ? destinationParentField .length : destinationIndex, sourceNode);
                  break;
               }
            }

            // End.

            ++ destinationIndex;
         }

         // End undo.

         UndoManager .shared .endUndo ();
      }
      if (event .originalEvent .dataTransfer .types .includes ("sunrize/field"))
      {
         const
            sourceElementId               = event .originalEvent .dataTransfer .getData ("sunrize/field"),
            sourceElement                 = $(`#${sourceElementId}`),
            sourceNode                    = this .getNode (sourceElement),
            sourceFields                  = Array .from (sourceNode .getUserDefinedFields ()),
            sourceField                   = this .getField (sourceElement),
            sourceIndex                   = sourceFields .indexOf (sourceField),
            sourceExecutionContextElement = sourceElement .closest (".scene", this .sceneGraph),
            sourceExecutionContext        = this .getNode (sourceExecutionContextElement);

         const
            destinationElement = $(event .target) .closest (".field", this .sceneGraph),
            destinationField   = this .getField (destinationElement);

         let destinationIndex = sourceFields .indexOf (destinationField);

         if (destinationElement .data ("drag-type") ==="drag-after")
            ++ destinationIndex;

         if (sourceIndex === destinationIndex || sourceIndex + 1 === destinationIndex)
            return;

         sourceFields .splice (sourceIndex, 1);
         sourceFields .splice (sourceIndex < destinationIndex ? destinationIndex - 1 : destinationIndex, 0, sourceField);

         UndoManager .shared .beginUndo (_("Move Field »%s«"), sourceField .getName ());
         Editor .setUserDefinedFields (sourceExecutionContext, sourceNode, sourceFields);
         UndoManager .shared .endUndo ();
      }
   }

   onDragEnd ()
   {
      // console .log ("onDragEnd")
   }

   getUndoDescriptionForNode (dropEffect, node, element)
   {
      if (Array .isArray (node))
      {
         switch (dropEffect)
         {
            case "copy": return _("Copy %s Nodes");
            case "link": return _("Link %s Nodes");
            case "move": return _("Move %s Nodes");
         }
      }
      else
      {
         if (element .closest (".imported-nodes") .length)
         {
            return _("Add Node %s »%s«");
         }
         else
         {
            if (node ?.getDisplayName ())
            {
               switch (dropEffect)
               {
                  case "copy": return _("Copy Node %s »%s«");
                  case "link": return _("Link Node %s »%s«");
                  case "move": return _("Move Node %s »%s«");
               }
            }
            else
            {
               switch (dropEffect)
               {
                  case "copy": return _("Copy Node %s");
                  case "link": return _("Link Node %s");
                  case "move": return _("Move Node %s");
               }
            }
         }
      }
   }

   getModelMatrix (nodeElement, self = true)
   {
      if (!nodeElement .length)
         return new X3D .Matrix4 ();

      const
         node        = this .getNode (nodeElement),
         modelMatrix = this .getModelMatrix (nodeElement .parent () .closest (".node", this .sceneGraph));

      if (self)
      {
         if (node .getType () .some (Set .prototype .has, this .matrixNodes))
            modelMatrix .multLeft (node .getMatrix ());
      }

      return modelMatrix;
   }
};
