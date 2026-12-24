// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Blob} from "../src/Blob.sol";
import {Collection} from "../src/Collection.sol";
import {Market} from "../src/Market.sol";
import {Sadu} from "../src/Sadu.sol";
import {Studio} from "../src/Studio.sol";

contract CollectionsTest is Test {
    Market market;
    Studio studio;
    address sara = makeAddr("sara");
    address omar = makeAddr("omar");

    function setUp() public {
        vm.warp(1_800_000_000);
        market = new Market(address(this), makeAddr("treasury"));
        studio = new Studio(address(market));
        vm.deal(omar, 100 ether);
    }

    function test_CreateAndMintInOneGo() public {
        bytes[] memory file = new bytes[](2);
        file[0] = "first half, ";
        file[1] = "second half";
        vm.prank(sara);
        Collection made = studio.createAndMint(_details("Dunes", 500), _work("Dawn"), file);
        assertEq(made.owner(), sara);
        assertEq(made.ownerOf(1), sara);
        assertEq(made.name(), "Dunes");
        assertEq(made.symbol(), "DUN");
        assertEq(made.totalSupply(), 1);
        (address artist, uint256 royalty) = made.royaltyInfo(1, 1 ether);
        assertEq(artist, sara);
        assertEq(royalty, 0.05 ether);

        string memory json = _decode(made.tokenURI(1));
        assertEq(vm.parseJsonString(json, ".name"), "Dawn");
        assertEq(vm.parseJsonString(json, ".description"), 'Says "hello"\nand more \\ here');
        assertEq(vm.parseJsonString(json, ".attributes[0].trait_type"), "Hour");
        assertEq(vm.parseJsonString(json, ".attributes[1].value"), "Glass");
        assertEq(
            vm.parseJsonString(json, ".image"),
            string.concat("data:image/webp;base64,", Base64.encode("first half, second half"))
        );
        assertEq(vm.parseJsonString(_decode(made.contractURI()), ".name"), "Dunes");
    }

    function test_LargestPictureCanBeReadInOneQuestion() public {
        bytes[] memory file = new bytes[](3);
        for (uint256 i; i < 3; ++i) {
            file[i] = vm.randomBytes(24_575);
        }
        vm.prank(sara);
        Collection made = studio.createAndMint(_details("Dunes", 500), _work("Dawn"), file);
        uint256 before = gasleft();
        string memory uri = made.tokenURI(1);
        // Wallets and explorers ask without naming a limit, and a node of ADI then stops at ten million.
        assertLt(before - gasleft(), 7_500_000);
        assertEq(
            vm.parseJsonString(_decode(uri), ".image"),
            string.concat("data:image/webp;base64,", Base64.encode(bytes.concat(file[0], file[1], file[2])))
        );
    }

    function test_PictureByLink() public {
        vm.startPrank(sara);
        Collection made = studio.create(_details("Dunes", 0));
        Collection.Work memory work = _work("Dusk");
        work.image = "https://example.org/dusk.png";
        delete work.traits;
        made.mint(omar, work, new bytes[](0));
        vm.stopPrank();
        string memory json = _decode(made.tokenURI(1));
        assertEq(vm.parseJsonString(json, ".image"), "https://example.org/dusk.png");
        assertEq(made.ownerOf(1), omar);
    }

    function test_FolderOfFiles() public {
        Collection.Details memory details = _details("Set", 0);
        details.folder = "ipfs://folder/";
        vm.startPrank(sara);
        Collection made = studio.create(details);
        made.mintFromFolder(sara, 3);
        made.mint(sara, _work("By hand"), new bytes[](0));
        assertEq(made.totalSupply(), 4);
        assertEq(made.tokenURI(3), "ipfs://folder/3.json");
        made.setFolder("https://example.org/");
        assertEq(made.tokenURI(3), "https://example.org/3.json");
        assertEq(vm.parseJsonString(_decode(made.tokenURI(4)), ".name"), "By hand");
        vm.expectRevert();
        made.tokenURI(5);

        Collection bare = studio.create(_details("Bare", 0));
        vm.expectRevert(Collection.NoFolder.selector);
        bare.mintFromFolder(sara, 1);
        vm.stopPrank();
    }

    function test_OnlyTheArtistRunsTheCollection() public {
        vm.prank(sara);
        Collection made = studio.create(_details("Dunes", 0));
        vm.startPrank(omar);
        vm.expectRevert();
        made.mint(omar, _work("Fake"), new bytes[](0));
        vm.expectRevert();
        made.mintFromFolder(omar, 1);
        vm.expectRevert();
        made.setFolder("x");
        vm.expectRevert();
        made.setRoyalty(omar, 1000);
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        made.initialize(omar, omar, _details("Mine", 0));
        vm.stopPrank();
        Collection blueprint = Collection(studio.blueprint());
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        blueprint.initialize(omar, omar, _details("Mine", 0));
        vm.expectRevert();
        vm.prank(address(studio));
        made.mint(omar, _work("Fake"), new bytes[](0));
    }

    function test_RoyaltyHasALimit() public {
        vm.startPrank(sara);
        vm.expectRevert(Collection.RoyaltyTooHigh.selector);
        studio.create(_details("Greedy", 1001));
        Collection made = studio.create(_details("Fair", 1000));
        vm.expectRevert(Collection.RoyaltyTooHigh.selector);
        made.setRoyalty(sara, 1001);
        made.setRoyalty(omar, 250);
        (address artist, uint256 royalty) = made.royaltyInfo(1, 1 ether);
        assertEq(artist, omar);
        assertEq(royalty, 0.025 ether);
    }

    function test_SellingNeedsNoApprovalUntilTheHolderSaysSo() public {
        vm.startPrank(sara);
        Collection made = studio.createAndMint(_details("Dunes", 500), _work("Dawn"), new bytes[](0));
        assertTrue(made.isApprovedForAll(sara, address(market)));
        assertFalse(made.isApprovedForAll(sara, omar));
        Market.Ask[] memory asks = new Market.Ask[](1);
        asks[0] = Market.Ask(address(made), 1, 1 ether, uint48(block.timestamp + 1 days));
        market.list(asks);

        made.setApprovalForAll(address(market), false);
        assertFalse(made.isApprovedForAll(sara, address(market)));
        vm.expectRevert(Market.NotApproved.selector);
        market.list(asks);
        vm.stopPrank();

        Market.Want[] memory wants = new Market.Want[](1);
        wants[0] = Market.Want(address(made), 1, 1 ether);
        vm.prank(omar);
        vm.expectRevert();
        market.buy{value: 1 ether}(wants);

        vm.prank(sara);
        made.setApprovalForAll(address(market), true);
        vm.prank(omar);
        market.buy{value: 1 ether}(wants);
        assertEq(made.ownerOf(1), omar);
        assertEq(sara.balance, 0.99 ether);
    }

    function testFuzz_BlobKeepsEveryByte(bytes memory data) public {
        assertEq(Blob.read(Blob.write(data)), data);
    }

    function test_BlobLimits() public {
        bytes memory most = new bytes(Blob.MAX_SIZE);
        most[most.length - 1] = 0x7f;
        assertEq(Blob.read(Blob.write(most)), most);
        vm.expectRevert(abi.encodeWithSelector(Blob.TooLarge.selector, Blob.MAX_SIZE + 1));
        this.store(new bytes(Blob.MAX_SIZE + 1));
        vm.expectRevert(Blob.NotStored.selector);
        this.load(omar);
    }

    function store(bytes calldata data) external returns (address) {
        return Blob.write(data);
    }

    function load(address place) external view returns (bytes memory) {
        return Blob.read(place);
    }

    // Sadu

    function test_WeaveThreeAtMost() public {
        Sadu sadu = new Sadu(address(market));
        vm.startPrank(sara);
        for (uint256 i = 1; i <= 3; ++i) {
            assertEq(sadu.weave(), i);
        }
        vm.expectRevert(Sadu.EnoughForOne.selector);
        sadu.weave();
        vm.stopPrank();
        vm.prank(omar);
        assertEq(sadu.weave(), 4);
        assertEq(sadu.ownerOf(4), omar);
        assertNotEq(sadu.seeds(1), sadu.seeds(2));
        assertTrue(sadu.isApprovedForAll(omar, address(market)));

        string memory json = _decode(sadu.tokenURI(2));
        assertEq(vm.parseJsonString(json, ".name"), "Sadu #2");
        assertEq(vm.parseJsonString(json, ".attributes[0].trait_type"), "Palette");
        assertEq(vm.parseJsonString(json, ".image"), string.concat("data:image/svg+xml;base64,", Base64.encode(bytes(sadu.draw(sadu.seeds(2))))));
        assertEq(vm.parseJsonString(_after(sadu.contractURI(), 27), ".symbol"), "SADU");
    }

    function test_SaduEndsAtAThousand() public {
        Sadu sadu = new Sadu(address(market));
        vm.store(address(sadu), _slotOfSupply(sadu), bytes32(uint256(1000)));
        assertEq(sadu.totalSupply(), 1000);
        vm.expectRevert(Sadu.AllWoven.selector);
        sadu.weave();
    }

    function testFuzz_EveryNumberMakesACloth(bytes32 seed) public {
        Sadu sadu = new Sadu(address(market));
        bytes memory cloth = bytes(sadu.draw(seed));
        assertGt(cloth.length, 3000);
        assertEq(cloth[0], "<");
        assertEq(cloth[cloth.length - 1], ">");
    }

    function _slotOfSupply(Sadu sadu) internal returns (bytes32 slot) {
        vm.record();
        sadu.totalSupply();
        (bytes32[] memory reads,) = vm.accesses(address(sadu));
        return reads[0];
    }

    function _details(string memory name, uint96 royalty) internal pure returns (Collection.Details memory) {
        return Collection.Details(name, "DUN", "Sand and light", "https://example.org/cover.png", "", royalty);
    }

    function _work(string memory name) internal pure returns (Collection.Work memory work) {
        work.name = name;
        work.about = 'Says "hello"\nand more \\ here';
        work.image = "image/webp";
        work.traits = new Collection.Trait[](2);
        work.traits[0] = Collection.Trait("Hour", "Dawn");
        work.traits[1] = Collection.Trait("Material", "Glass");
    }

    function _decode(string memory uri) internal pure returns (string memory) {
        return string(Base64.decode(_after(uri, 29)));
    }

    function _after(string memory text, uint256 skip) internal pure returns (string memory) {
        bytes memory from = bytes(text);
        bytes memory rest = new bytes(from.length - skip);
        for (uint256 i; i < rest.length; ++i) {
            rest[i] = from[skip + i];
        }
        return string(rest);
    }
}
