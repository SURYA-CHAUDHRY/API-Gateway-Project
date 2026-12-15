const express = require("express");
const jwt = require("jsonwebtoken");
const config = require("../config");

const router = express.Router();

/**
 * @openapi
 * /token:
 *   get:
 *     summary: Issue a demo JWT (development only)
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: JWT token
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 token:
 *                   type: string
 */
router.get("/", (req, res) => {
  if (!config.enableDemoToken) {
    return res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Demo token endpoint is disabled" },
    });
  }
  const token = jwt.sign(
    { userId: 1, role: "admin" },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "1h" }
  );
  res.json({ token });
});

module.exports = router;
