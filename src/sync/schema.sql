-- Independent transport schema. Does not alter the 21 business tables.
CREATE TABLE IF NOT EXISTS sync_outbox (
 message_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 peer_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 command_hash BINARY(32) NOT NULL,
 wire MEDIUMBLOB NOT NULL,
 wire_hash BINARY(32) NOT NULL,
 receipt MEDIUMBLOB NULL,
 state ENUM('PENDING','DELIVERED') NOT NULL DEFAULT 'PENDING',
 created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 delivered_at DATETIME(6) NULL,
 UNIQUE KEY uq_origin_request(peer_id,request_id),
 KEY ix_pending(state,created_at,message_id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS sync_inbox (
 message_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 sender_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 request_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 wire_hash BINARY(32) NOT NULL,
 wire MEDIUMBLOB NOT NULL,
 receipt MEDIUMBLOB NOT NULL,
 state ENUM('PENDING_REVIEW') NOT NULL DEFAULT 'PENDING_REVIEW',
 received_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 UNIQUE KEY uq_sender_request(sender_id,request_id),
 KEY ix_review(state,received_at,message_id)
) ENGINE=InnoDB;
