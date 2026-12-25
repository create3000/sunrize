"use strict";

const
   X3DNodeTool = require ("../Core/X3DNodeTool"),
   ToolColors  = require ("../Core/ToolColors");

class X3DGeometryNodeTool extends X3DNodeTool
{
   #linesCoord;
   #pointsCoord;

   async initializeTool (type)
   {
      await super .loadTool ("tool", __dirname, "X3DGeometryNodeTool.x3d");

      this .tool .linesColor  = ToolColors .BLUE;
      this .tool .pointsColor = ToolColors .BLUE;

      if (type === "CUSTOM")
         return;

      this .node ._rebuild .addInterest ("set_toolRebuildGeometry", this);

      this .#linesCoord  = this .getToolScene () .createNode ("CoordinateDouble");
      this .#pointsCoord = this .getToolScene () .createNode ("CoordinateDouble");

      this .set_toolRebuildGeometry ();
   }

   disposeTool ()
   {
      this .node ._rebuild .removeInterest ("set_toolRebuildGeometry", this);

      super .disposeTool ();
   }

   set_toolRebuildGeometry ()
   {
      switch (this .getGeometryType ())
      {
         case 0:
         case 1:
         {
            this .tool .pointsDisplay = true;
            this .tool .linesDisplay  = false;

            const coord = this .getCoord ?.();

            if (coord)
            {
               this .tool .pointsCoord = coord;
               this .tool .targets     = this .getTargets ();

               this .addExternalNode (this .tool .pointsCoord);
               this .addExternalNode (this .tool .targets);
            }
            else
            {
               const points = this .node .getVertices () .filter ((_, i) => i % 4 < 3);

               this .#pointsCoord .point = points;
               this .tool .pointsCoord   = this .#pointsCoord;
               this .tool .targets       = null;
            }

            break;
         }
         case 2:
         case 3:
         {
            this .tool .pointsDisplay = false;
            this .tool .linesDisplay  = true;

            const coord = this .getCoord ?.();

            if (coord)
            {
               const
                  numPoints    = this .node .getVertices () .length / 4,
                  coordIndices = this .getCoordIndices (),
                  coordIndex   = [ ];

               for (let i = 0; i < numPoints; i += 3)
               {
                  coordIndex .push (
                     coordIndices [i],
                     coordIndices [i + 1],
                     coordIndices [i + 2],
                     coordIndices [i],
                     -1,
                  );
               }

               this .tool .set_linesCoordIndex = coordIndex;
               this .tool .linesCoord          = coord;
               this .tool .targets             = this .getTargets ();

               this .addExternalNode (this .tool .linesCoord);
               this .addExternalNode (this .tool .targets);
            }
            else
            {
               const
                  points    = this .node .getVertices () .filter ((_, i) => i % 4 < 3),
                  numPoints = points .length / 3;

               if (numPoints !== this .#linesCoord .point .length)
               {
                  const coordIndex = [ ];

                  for (let i = 0; i < numPoints; i += 3)
                     coordIndex .push (i, i + 1, i + 2, i, -1);

                  this .tool .set_linesCoordIndex = coordIndex;
               }

               this .#linesCoord .point = points;
               this .tool .linesCoord   = this .#linesCoord;
               this .tool .targets      = null;
            }

            break;
         }
      }
   }

   traverseBefore (type, renderObject)
   {
      this .node .traverseBefore ?.(type, renderObject);
   }

   traverseAfter (type, renderObject)
   {
      this .traverse (type, renderObject);

      this .node .traverseAfter ?.(type, renderObject);
   }
}

module .exports = X3DGeometryNodeTool;
