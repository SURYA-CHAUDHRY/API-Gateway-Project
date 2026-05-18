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
  const token = jwt.sign(
    { userId: 1, role: "admin" },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
  res.json({ token });
});

module.exports = router;
