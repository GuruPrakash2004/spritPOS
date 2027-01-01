-- Closing Stock Entry tables, for a shop database that has none (the desktop ships them only with the Drops client's form).
-- NOT a copy of the desktop's own definition (no database with it was available): the columns are the ones the web app
-- reads and writes (app/sqlstore.py, app/db_store.py), typed like TrnHdrSTKDED. Back up the database before running.
IF OBJECT_ID('dbo.TrnHdrCSE', 'U') IS NULL
CREATE TABLE dbo.TrnHdrCSE (
    CSEID      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TrnHdrCSE PRIMARY KEY,
    CSENO      VARCHAR(20)   NOT NULL,
    Prefix     VARCHAR(10)   NOT NULL,
    PrintCSENO VARCHAR(50)   NOT NULL,
    CSEDate    DATETIME      NOT NULL,
    ASONDT     DATETIME      NOT NULL,
    TOTINTQTY  NUMERIC(19,2) NULL,
    INVNO      VARCHAR(50)   NULL,
    Authorised CHAR(1)       NOT NULL CONSTRAINT DF_TrnHdrCSE_Authorised DEFAULT 'Y',
    Cancelled  CHAR(1)       NOT NULL CONSTRAINT DF_TrnHdrCSE_Cancelled DEFAULT 'N',
    AddedBy    VARCHAR(50)   NOT NULL,
    AddedOn    DATETIME      NOT NULL,
    ChangedBy  VARCHAR(50)   NULL,
    ChangedOn  DATETIME      NULL
);
GO
IF OBJECT_ID('dbo.TrnDtlCSE', 'U') IS NULL
CREATE TABLE dbo.TrnDtlCSE (
    CSEID         INT           NOT NULL,
    CSEDtlID      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TrnDtlCSE PRIMARY KEY,
    SlNo          INT           NOT NULL,
    ItemSlNO      INT           NOT NULL,
    ITEMID        INT           NOT NULL,
    UOMID         INT           NOT NULL,
    ShortClosed   CHAR(1)       NOT NULL CONSTRAINT DF_TrnDtlCSE_ShortClosed DEFAULT 'N',
    ShortClosedBy INT           NOT NULL CONSTRAINT DF_TrnDtlCSE_ShortClosedBy DEFAULT 0,
    OPQTY         NUMERIC(19,2) NULL,
    CLQTY         NUMERIC(19,2) NULL,
    INVQTY        NUMERIC(19,2) NULL,
    ITEMGROUPNAME VARCHAR(100)  NULL
);
